import { assertImportFile, cellsOf, ImportFileError, MAX_IMPORT_ROWS, readRows, templateWorkbook, type TImportResult, type TRowError } from '@shared/import';
import { decideMakerChecker } from '@shared/approval/maker-checker';
import { inject, injectable } from 'tsyringe';
import { DRIZZLE_TOKEN } from '@di/provider';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import type { TPaginationResult } from '@ims-erp/common';
import type {
	AdjustmentStatus,
	MovementType,
	TStockAdjustmentItemSelect,
	TStockAdjustmentSelect,
} from '@drizzle/schemas/inventory.schema';
import type {
	IAdjustmentRepository,
	TAdjustmentLineInput,
	TAdjustmentPaginationRequest,
} from '../contracts/adjustment.repository.interface';
import {
	ADJUSTMENT_REPOSITORY_TOKEN,
	STOCK_SERVICE_TOKEN,
} from '../constants/di';
import type { StockService } from './stock.service';
import type { TTx } from '@drizzle/types';
import { INVENTORY_NUMBERING_SERVICE_TOKEN } from '../constants/di';
import type { InventoryNumberingService } from './inventory-numbering.service';
import {
	AdjustmentCostMissingError,
	AdjustmentDuplicateLineError,
	AdjustmentHasNoLinesError,
	AdjustmentNotFoundError,
	AdjustmentTransitionError,
	InventoryReferenceError,
	InventoryRuleViolationError,
	SelfApprovalForbiddenError,
} from '../errors/inventory.errors';
import { AuditWriter, SYSTEM_AUDIT_ACTOR, type TAuditActor } from '@shared/audit';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '@app/product/constants/di';
import { POSTING_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { PostingService } from '@app/finance/services/posting.service';
import { inventoryValue } from '@app/finance/utils/inventory-value';
import type { ExportedProductService } from '@app/product/services/exported-product.service';
import { EXPORTED_USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { ExportedUserService } from '@app/user/services/exported-user.service';
import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';

/**
 * Adapts the route-layer {@link TAdjustmentActor} (permission flags, no
 * request context) to the audit actor shape. The controller supplies
 * email/ip/user-agent via {@link TAuditActor} on methods that take
 * one directly; transitions only need the user id.
 */
function actorAuditActor(actor: TAdjustmentActor): TAuditActor {
	return { userId: actor.actorUserId ?? 'system', email: actor.email ?? null };
}

/**
 * Legal status edges for an adjustment document.
 *
 * @remarks
 * Two terminal branches: `rejected` and `cancelled` go nowhere, and `posted` is
 * final because the movements it wrote are immutable. Declaring the machine as
 * data rather than a chain of `if`s means an illegal edge is impossible to
 * forget to forbid — see {@link AdjustmentService.transition}.
 */
const ADJUSTMENT_TRANSITIONS: Record<
	AdjustmentStatus,
	readonly AdjustmentStatus[]
> = {
	draft: ['submitted', 'cancelled'],
	submitted: ['approved', 'rejected', 'cancelled'],
	approved: ['posted'],
	rejected: [],
	posted: [],
	cancelled: [],
};

/**
 * Whether a transition is legal.
 *
 * @param from - Current status
 * @param to - Requested status
 * @remarks
 * The status column is `text` in the schema, so the value arrives as a plain
 * `string` and is narrowed with a membership test rather than cast — an
 * unrecognised status therefore falls through to "illegal edge" instead of
 * throwing a `TypeError` on an undefined lookup.
 */
function isLegalTransition(from: string, to: AdjustmentStatus): boolean {
	if (!(from in ADJUSTMENT_TRANSITIONS)) return false;
	return ADJUSTMENT_TRANSITIONS[from as AdjustmentStatus].includes(to);
}

/**
 * Performs one status change on an adjustment.
 *
 * @remarks
 * `approve` and `post` carry the extra facts the document must record to stay
 * attributable; the rest only move the status.
 */


/**
 * Actor context for a transition.
 *
 * @remarks
 * `actorUserId` is the person acting. `canSelfApprove` is derived at the route
 * layer from the session's effective permissions — the service does not read
 * the session, so it stays testable and free of transport concerns.
 */
export type TAdjustmentActor = {
	/** The acting user id, recorded on approve/post. */
	actorUserId: string | null;
	/**
	 * The actor's roles in the resolved organization (P7-3, K1): only the
	 * owner may approve an adjustment they raised. Replaces the old
	 * `canSelfApprove` bypass that let any approver approve their own.
	 */
	roles: readonly string[];
	/** P7-3: the actor's email, for a readable audit row. */
	email?: string | null;
};

/** A document plus its lines. */
export type TAdjustmentDetail = {
	adjustment: TStockAdjustmentSelect;
	lines: TStockAdjustmentItemSelect[];
	/**
	 * Display names for the ids on the document, filled by
	 * {@link AdjustmentService.findDetail} so the screen never shows raw ids.
	 * Absent on the write paths, which the client re-reads anyway.
	 */
	names?: TAdjustmentNames;
	/**
	 * PH-ADJ: the average cost (IDR minor units) of each line's balance, keyed
	 * by line id; `null` when the balance has none yet. The controller strips it
	 * for callers without `product:read_cost`.
	 */
	averageCosts?: Record<string, number | null>;
};

/** Names for the product and person ids a document carries. */
export type TAdjustmentNames = {
	/** Product name and SKU by product id; unknown ids are absent. */
	products: Record<string, { name: string; sku: string }>;
	/** User display name by user id (requester, approver); unknown ids are absent. */
	people: Record<string, string>;
};

/**
 * Stock adjustment application service.
 *
 * @remarks
 * An adjustment is a **document with an approval chain**, not a bare movement:
 * `draft → submitted → approved|rejected → posted|cancelled`. Only `posted`
 * writes ledger rows, and it writes them **once** — `posted_at IS NOT NULL` is
 * the idempotency guard, so a retried POST cannot double-count.
 *
 * Three rules are enforced here because no single table can express them:
 *
 * 1. **Legal edges only.** {@link ADJUSTMENT_TRANSITIONS} is the machine; any
 *    other edge is a 422.
 * 2. **No self-approval** unless the actor holds `stock_adjustment:approve`.
 * 3. **A line stores counted totals, not deltas.** `quantity_after` comes from
 *    the client, `quantity_before` is snapshotted from the live balance, and the
 *    movement direction is derived from their difference. A line where the two
 *    are equal writes **no** movement: `movements_quantity_check` forbids
 *    `quantity = 0`, and "the count agreed with the system" is not a movement.
 *
 * Posting takes the balance scope from the **warehouse** (via
 * {@link StockService.resolveScope}), so an adjustment raised by a tenant
 * against a global warehouse moves the shared balance — the tenant still owns
 * the document, but the stock is shared.
 */
/** L-12-D: columns of the opening stock import template, in order. */
export const OPENING_STOCK_COLUMNS = ['gudang', 'sku', 'jumlah', 'harga_beli', 'catatan'] as const;

/** Unit cost typed in rupiah → minor units; empty = `null` (cost entered at approval); invalid `undefined`. */
function openingCost(value: string): number | null | undefined {
	if (value.trim() === '') return null;
	const normalized = value.replace(/[Rp\s]/gi, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
	if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return undefined;
	return Math.round(Number(normalized) * 100);
}

@injectable()
export class AdjustmentService {
	constructor(
		@inject(ADJUSTMENT_REPOSITORY_TOKEN)
		private readonly adjustmentRepository: IAdjustmentRepository,
		/** Product validation, read through the `product` module (ADR-0026). */
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly products: Pick<ExportedProductService, 'assertProduct' | 'productsById'> & Partial<Pick<ExportedProductService, 'productsBySku'>>,
		@inject(STOCK_SERVICE_TOKEN)
		private readonly stockService: StockService,
		/**
		 * ERP-0009 numbering authority: adjustment codes are sequence-allocated
		 * inside the creating transaction (hardening plan D4).
		 */
		@inject(INVENTORY_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: Pick<InventoryNumberingService, 'next'>,
		/** Fire-and-forget audit writer (hardening plan D3). */
		private readonly audit: AuditWriter,
		@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase,
		/** Requester/approver names, read through the `user` module contract. */
		@inject(EXPORTED_USER_SERVICE_TOKEN)
		private readonly users: Pick<ExportedUserService, 'summaries'>,
		/** Bin ownership, read through the `warehouse` module (ADR-0026). */
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses: Pick<ExportedWarehouseService, 'storageInWarehouse'> & Partial<Pick<ExportedWarehouseService, 'warehousesByCode'>>,
		/** ERP-0137: posted adjustments book inventory against inventory variance. */
		@inject(POSTING_SERVICE_TOKEN)
		private readonly posting?: Pick<PostingService, 'postBusinessEvent'>,
	) {}

	/** Fetches one page of adjustment documents. */
	paginate(
		request: TAdjustmentPaginationRequest,
	): Promise<TPaginationResult<TStockAdjustmentSelect>> {
		return this.adjustmentRepository.paginate(request);
	}

	/**
	 * Fetches one document with its lines.
	 *
	 * @param id - The document id
	 * @param organizationId - Tenant the caller may see, or `undefined` for an
	 *   application admin
	 * @throws {AdjustmentNotFoundError} When absent, archived, or out of scope
	 */
	async findDetail(
		id: string,
		organizationId: string | undefined,
	): Promise<TAdjustmentDetail> {
		const adjustment = await this.requireDocument(id, organizationId);
		const lines = await this.adjustmentRepository.listLines(id);
		const [names, averages] = await Promise.all([this.namesFor(adjustment, lines), this.averageCosts(adjustment, lines)]);
		return { adjustment, lines, names, averageCosts: Object.fromEntries(averages) };
	}

	/** The average cost of each line's balance (`null` = none yet), keyed by line id. */
	private async averageCosts(
		adjustment: TStockAdjustmentSelect,
		lines: readonly TStockAdjustmentItemSelect[],
	): Promise<Map<string, number | null>> {
		const result = new Map<string, number | null>();
		if (!adjustment.warehouseId || lines.length === 0) return result;
		const { scopeOrganizationId } = await this.stockService.resolveScope(adjustment.warehouseId);
		for (const line of lines) {
			if (!line.productId) continue;
			const balance = await this.stockService.balanceFor(scopeOrganizationId, adjustment.warehouseId, line.productId, line.binId);
			const average = Number(balance?.averageCost ?? 0);
			result.set(line.id, average > 0 ? average : null);
		}
		return result;
	}

	/**
	 * Resolves the display names of a document's products and people through
	 * the owning modules' contracts (never their tables).
	 */
	private async namesFor(
		adjustment: TStockAdjustmentSelect,
		lines: readonly TStockAdjustmentItemSelect[],
	): Promise<TAdjustmentNames> {
		const productIds = [...new Set(lines.map((line) => line.productId).filter((value): value is string => !!value))];
		const userIds = [adjustment.requestedBy, adjustment.approvedBy].filter((value): value is string => !!value);
		const [products, people] = await Promise.all([
			this.products.productsById(productIds),
			this.users.summaries(userIds),
		]);
		return {
			products: Object.fromEntries([...products].map(([key, product]) => [key, { name: product.name, sku: product.sku }])),
			people: Object.fromEntries([...people].map(([key, person]) => [key, person.name])),
		};
	}

	/**
	 * Raises a new adjustment in `draft`.
	 *
	 * @param organizationId - The tenant raising it (never null)
	 * @param data - Header fields plus the requested lines
	 * @param actor - Who is raising it
	 * @throws {InventoryReferenceError} When the warehouse is absent
	 * @throws {AdjustmentHasNoLinesError} When no lines are supplied
	 * @throws {InventoryReferenceError} When a line references an unknown product
	 */
	async create(
		organizationId: string,
		data: {
			warehouseId: string;
			adjustmentType: TStockAdjustmentSelect['adjustmentType'];
			reasonCode?: string | null;
			notes?: string | null;
			lines: readonly TAdjustmentLineInput[];
		},
		actor: TAdjustmentActor,
	): Promise<TAdjustmentDetail> {
		if (data.lines.length === 0) throw new AdjustmentHasNoLinesError();
		// Validates the warehouse exists and is alive before anything is written.
		await this.stockService.resolveScope(data.warehouseId);

		const now = new Date();

		return this.database.transaction(async (tx) => {
			// Sequence-allocated code (ERP-0009, hardening plan D4) — inside the
			// transaction, so a rollback releases the number (accepted gap) and
			// concurrent creates get strictly distinct codes with no retry loop.
			// Replaces the former time-stamp + random-suffix + collision-retry
			// scheme.
			const code = await this.adjustmentCode(tx, organizationId);
			const adjustment = await this.adjustmentRepository.create(
				{
					organizationId,
					code,
					warehouseId: data.warehouseId,
					adjustmentType: data.adjustmentType,
					status: 'draft',
					reasonCode: data.reasonCode ?? null,
					notes: data.notes ?? null,
					requestedBy: actor.actorUserId,
					requestedAt: now,
					createdAt: now,
				},
				tx,
			);

			const lines = await this.adjustmentRepository.createLines(
				await this.buildLines(
					organizationId,
					adjustment.id,
					requireId(adjustment.warehouseId, 'warehouse'),
					data.lines,
				),
				tx,
			);

			return { adjustment, lines };
		}).then(async (detail) => {
			await this.audit.record({
				actor: actorAuditActor(actor),
				action: 'stock_adjustment.created',
				targetType: 'stock_adjustment',
				targetId: detail.adjustment.id,
				organizationId,
				meta: {
					code: detail.adjustment.code,
					adjustmentType: detail.adjustment.adjustmentType,
					lineCount: detail.lines.length,
				},
			});
			return detail;
		});
	}

	/** The opening stock import template (L-12-D): one warehouse per file. */
	openingStockTemplate(): Promise<Uint8Array> {
		return templateWorkbook('Stok awal', [...OPENING_STOCK_COLUMNS], [['GDG-UTAMA', 'KTR-001', '10', '1800000', '']]);
	}

	/**
	 * Imports opening stock as one draft adjustment (L-12-D, NM-2): all rows
	 * or none, one warehouse per file, each line the counted quantity
	 * (`recount`, reason `opening_stock`). The draft still goes through
	 * submit and the owner's approval like any adjustment.
	 *
	 * @param options.withCost - The caller may enter unit costs (`product:read_cost`); otherwise the cost column is ignored
	 * @param options.assertWarehouseLive - Throws when the warehouse is absent or soft-deleted (BE-8-3)
	 */
	async importOpeningStock(
		organizationId: string,
		file: unknown,
		actor: TAdjustmentActor,
		options: { withCost: boolean; assertWarehouseLive: (warehouseId: string) => Promise<void> },
	): Promise<TImportResult & { adjustmentId?: string; adjustmentCode?: string }> {
		const rows = await readRows(assertImportFile(file));
		if (rows.length === 0) throw new ImportFileError('empty');
		if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError('tooMany');
		const parsedRows = rows.map(({ row, cells }) => ({ row, cells: cellsOf(OPENING_STOCK_COLUMNS, cells) }));
		if (!this.warehouses.warehousesByCode || !this.products.productsBySku) throw new Error('Opening stock import is not wired');
		const [warehouses, products] = await Promise.all([
			this.warehouses.warehousesByCode(),
			this.products.productsBySku(organizationId, parsedRows.map(({ cells }) => cells.sku)),
		]);
		const errors: TRowError[] = [];
		const lines: TAdjustmentLineInput[] = [];
		const seen = new Set<string>();
		let warehouseCode: string | null = null;
		// BE-9-2: the file's warehouse, known once its first row resolved.
		const fileWarehouse = parsedRows
			.map(({ cells }) => warehouses.get(cells.gudang.toUpperCase()))
			.find((warehouse) => warehouse?.isActive);
		for (const { row, cells } of parsedRows) {
			const code = cells.gudang.toUpperCase();
			const warehouse = warehouses.get(code);
			if (!warehouse || !warehouse.isActive) errors.push({ row, code: 'warehouseUnknown', value: cells.gudang });
			else if (warehouseCode !== null && code !== warehouseCode) errors.push({ row, code: 'warehouseMixed', value: cells.gudang });
			else warehouseCode = code;
			const product = products.get(cells.sku.toLowerCase());
			if (!product) errors.push({ row, code: 'productUnknown', value: cells.sku });
			else if (!product.isStockTracked) errors.push({ row, code: 'notStockTracked', value: cells.sku });
			else if (product.isSerialized) errors.push({ row, code: 'serialized', value: cells.sku });
			else if (seen.has(product.id)) errors.push({ row, code: 'duplicate', value: cells.sku });
			else if (fileWarehouse && !(await this.stockService.materialStorableIn(product.id, fileWarehouse.id))) {
				errors.push({ row, code: 'storageWarehouseMismatch', value: cells.sku });
			}
			const quantity = Number(cells.jumlah.replace(',', '.'));
			if (cells.jumlah === '' || !Number.isFinite(quantity) || quantity <= 0) errors.push({ row, code: 'quantityInvalid', value: cells.jumlah });
			const cost = openingCost(cells.harga_beli);
			if (cost === undefined) errors.push({ row, code: 'amountInvalid', value: cells.harga_beli });
			if (product && !seen.has(product.id)) seen.add(product.id);
			if (product && errors.every((error) => error.row !== row)) {
				lines.push({
					productId: product.id,
					quantityAfter: quantity.toFixed(3),
					unitCost: options.withCost && cost !== undefined ? cost : null,
					note: cells.catatan || null,
				} as TAdjustmentLineInput);
			}
		}
		if (errors.length > 0 || !warehouseCode) return { imported: 0, errors: errors.sort((a, b) => a.row - b.row) };
		const warehouseId = warehouses.get(warehouseCode)!.id;
		await options.assertWarehouseLive(warehouseId);
		const detail = await this.create(
			organizationId,
			{ warehouseId, adjustmentType: 'recount', reasonCode: 'opening_stock', notes: 'Stok awal (impor L-12-D)', lines },
			actor,
		);
		return { imported: lines.length, errors: [], adjustmentId: detail.adjustment.id, adjustmentCode: detail.adjustment.code };
	}

	/**
	 * Replaces the lines of a `draft` adjustment.
	 *
	 * @param id - The document id
	 * @param organizationId - Tenant scope
	 * @param inputs - The new line set
	 * @throws {AdjustmentTransitionError} When the document is not a draft
	 */
	async setLines(
		id: string,
		organizationId: string,
		inputs: readonly TAdjustmentLineInput[],
	): Promise<TAdjustmentDetail> {
		if (inputs.length === 0) throw new AdjustmentHasNoLinesError();
		const adjustment = await this.requireDocument(id, organizationId);
		if (adjustment.status !== 'draft') {
			throw new AdjustmentTransitionError(adjustment.status, 'draft');
		}
		const lines = await this.adjustmentRepository.replaceLines(
			id,
			await this.buildLines(
				organizationId,
				id,
				requireId(adjustment.warehouseId, 'warehouse'),
				inputs,
			),
		);
		return { adjustment, lines };
	}

	/** Moves `draft → submitted`. */
	async submit(
		id: string,
		organizationId: string,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TStockAdjustmentSelect> {
		return this.transition(id, organizationId, 'submitted', {}, actor);
	}

	/**
	 * Moves `submitted → approved`, refusing self-approval.
	 *
	 * @param id - The document id
	 * @param organizationId - Tenant scope
	 * @param actor - Who is approving; must differ from the requester
	 * @throws {SelfApprovalForbiddenError} When the approver raised it and does
	 *   not hold the self-approval permission
	 */
	async approve(
		id: string,
		organizationId: string,
		actor: TAdjustmentActor,
		/**
		 * PH-ADJ: unit costs (IDR minor units) the approver entered, by line id.
		 * Only `product:read_cost` holders may send them (the controller drops
		 * them otherwise).
		 */
		costs: Readonly<Record<string, number>> = {},
	): Promise<TStockAdjustmentSelect> {
		const adjustment = await this.requireDocument(id, organizationId);
		// K1 (P7-3), checked before the transition so the refusal is a specific
		// 403 rather than a generic transition error.
		const verdict = actor.actorUserId
			? decideMakerChecker({ makerUserId: adjustment.requestedBy, approver: { userId: actor.actorUserId, roles: actor.roles } })
			: 'other';
		if (verdict === 'refused') throw new SelfApprovalForbiddenError();
		if (!isLegalTransition(adjustment.status, 'approved')) throw new AdjustmentTransitionError(adjustment.status, 'approved');
		// FU8: the counter enters no cost; a line that adds stock takes the
		// approver's price, else the balance's average cost, else it is refused.
		const lineCosts = await this.costsForApproval(adjustment, costs);
		const patch = { approvedBy: actorAuditActor(actor).userId, approvedAt: new Date() };
		if (verdict !== 'self') {
			if (lineCosts.length > 0) await this.adjustmentRepository.setLineCosts(lineCosts);
			return this.transition(id, organizationId, 'approved', patch, actorAuditActor(actor));
		}
		// The owner's self-approval and its audit row commit together (ADR-0006 item 6).
		return this.database.transaction(async (tx) => {
			if (lineCosts.length > 0) await this.adjustmentRepository.setLineCosts(lineCosts, tx);
			const updated = await this.adjustmentRepository.update(id, { status: 'approved', ...patch }, tx);
			if (!updated) throw new AdjustmentNotFoundError();
			await this.audit.recordInTx(
				{
					actor: actorAuditActor(actor),
					action: 'stock_adjustment.approved',
					targetType: 'stock_adjustment',
					targetId: id,
					organizationId,
					meta: AuditWriter.selfApproved({ code: adjustment.code, from: adjustment.status, to: 'approved' }),
				},
				tx,
			);
			return updated;
		});
	}

	/** Moves `submitted → rejected`; the reason is required (FU8) and shown on the document. */
	async reject(
		id: string,
		organizationId: string,
		reason: string,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TStockAdjustmentSelect> {
		return this.transition(id, organizationId, 'rejected', { rejectionReason: reason }, actor, { reason });
	}

	/** Moves `draft|submitted → cancelled`. */
	async cancel(
		id: string,
		organizationId: string,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TStockAdjustmentSelect> {
		return this.transition(id, organizationId, 'cancelled', {}, actor);
	}

	/**
	 * Moves `approved → posted`, writing one movement per changed line.
	 *
	 * @remarks
	 * Idempotent: a document already carrying `posted_at` is returned untouched,
	 * so a retried request cannot post its movements twice.
	 *
	 * Each line's movement and balance delta are written by
	 * {@link StockService.postMovement}, joining the posting transaction. The
	 * status flip happens FIRST inside the transaction as an atomic
	 * conditional claim: of two concurrent posts exactly one wins, and a
	 * failure on any line rolls back the claim along with every movement, so
	 * a half-posted document is impossible.
	 *
	 * A line whose `quantity_after` equals the live `quantity_before` writes
	 * nothing — a recount that agrees is a valid outcome, and the document still
	 * reaches `posted`.
	 *
	 * @param id - The document id
	 * @param organizationId - Tenant scope
	 * @param actor - Who is posting
	 * @throws {AdjustmentTransitionError} When not `approved`
	 */
	async post(
		id: string,
		organizationId: string,
		actor: TAdjustmentActor,
	): Promise<TAdjustmentDetail> {
		const adjustment = await this.requireDocument(id, organizationId);
		if (adjustment.status === 'posted') {
			return {
				adjustment,
				lines: await this.adjustmentRepository.listLines(id),
			};
		}
		if (!isLegalTransition(adjustment.status, 'posted')) {
			throw new AdjustmentTransitionError(adjustment.status, 'posted');
		}

		const lines = await this.adjustmentRepository.listLines(id);
		if (lines.length === 0) throw new AdjustmentHasNoLinesError();

		const { scopeOrganizationId } = await this.stockService.resolveScope(
			requireId(adjustment.warehouseId, 'warehouse'),
		);

		// ONE transaction for the claim and every per-line movement (hardening
		// plan Phase I-4): a failed line rolls back all prior lines AND the
		// claim, so a partial posting of an approved adjustment is impossible.
		// The status flip happens FIRST inside the transaction as an atomic
		// conditional claim (`WHERE status = 'approved' AND posted_at IS
		// NULL`): of two concurrent posts exactly one wins; the loser fails
		// here rather than double-posting. A rollback of any movement returns
		// the document to `approved` and re-postable — no compensating update.
		const posted = await this.database.transaction(async (tx) => {
			const valued: Array<{ productId: string; value: number; increase: boolean }> = [];
			const claimed = await this.adjustmentRepository.claimForPost(id, tx);
			if (!claimed) throw new AdjustmentTransitionError('approved', 'posted');

			for (const line of lines) {
				// The live balance, not the stored snapshot: the snapshot is what
				// the counter saw, but the movement must reflect reality now.
				const current = await this.stockService.balanceFor(
					scopeOrganizationId,
					requireId(adjustment.warehouseId, 'warehouse'),
					requireId(line.productId, 'product'),
					line.binId,
				);


				const before = Number(current?.quantityOnHand ?? '0');
				const after = Number(line.quantityAfter);
				const delta = after - before;

				// A recount that agrees with the system is not a movement:
				// `stock_movements_quantity_check` forbids `quantity = 0`, and
				// the document still reaches `posted`. Without this the agree-
				// path would either post a zero row (rejected by the schema
				// check) or double-count the balance.
				if (delta === 0) continue;

				// FU8: an increase needs a cost. The approval stamped one; a line
				// that only turned into an increase since then falls back to the
				// average, and without one the whole posting is refused.
				if (delta > 0 && line.unitCost === null && Number(current?.averageCost ?? 0) <= 0) {
					throw new AdjustmentCostMissingError(await this.productName(requireId(line.productId, 'product')));
				}

				const movementType: MovementType =
					delta > 0 ? 'adjustment_in' : 'adjustment_out';

				const movement = await this.stockService.postMovement(
					{
						// The acting tenant is recorded on the ledger even when the
						// warehouse is global and the balance is shared.
						actorOrganizationId: organizationId,
						warehouseId: requireId(adjustment.warehouseId, 'warehouse'),
						binId: line.binId,
						productId: requireId(line.productId, 'product'),
						movementType,
						// postMovement takes an unsigned quantity; direction is the type.
						quantity: Math.abs(delta).toFixed(3),
						// An increase enters at the line's cost (opening stock);
						// without one, and for every decrease, the moving average
						// applies.
						unitCost: delta > 0 ? line.unitCost : null,
						referenceType: 'manual_adjustment',
						referenceId: adjustment.id,
						createdBy: actor.actorUserId,
						notes: line.note ?? adjustment.notes ?? null,
					},
					tx,
				);
				valued.push({
					productId: requireId(line.productId, 'product'),
					value: inventoryValue(Math.abs(delta), movement.movement.unitCost),
					increase: delta > 0,
				});
			}

			// ERP-0137 (grill Q40): Dr inventory / Cr inventory variance for gains,
			// the reverse for losses, at the movement's cost.
			const journalLines = valued
				.filter((line) => line.value > 0)
				.flatMap((line) =>
					line.increase
						? [
								{ role: 'inventory', debit: line.value, credit: 0, productId: line.productId },
								{ role: 'inventory_variance', debit: 0, credit: line.value, productId: line.productId },
							]
						: [
								{ role: 'inventory_variance', debit: line.value, credit: 0, productId: line.productId },
								{ role: 'inventory', debit: 0, credit: line.value, productId: line.productId },
							],
				);
			if (this.posting && journalLines.length > 0) {
				await this.posting.postBusinessEvent(tx, {
					organizationId,
					entryDate: new Date().toISOString().slice(0, 10),
					sourceModule: 'inventory',
					sourceType: 'stock_adjustment',
					sourceId: adjustment.id,
					idempotencyKey: `stock_adjustment:${adjustment.id}`,
					eventType: 'inventory.adjustment_posted',
					description: `Stock adjustment ${adjustment.code ?? ''}`.trim(),
					actorUserId: actor.actorUserId,
					lines: journalLines,
				});
			}

			return claimed;
		});

		await this.audit.record({
			actor: actorAuditActor(actor),
			action: 'stock_adjustment.posted',
			targetType: 'stock_adjustment',
			targetId: id,
			organizationId,
			meta: {
				code: adjustment.code,
				movementsPosted: lines.length,
			},
		});

		return { adjustment: posted, lines };
	}

	/**
	 * Applies one status change, refusing any edge the machine forbids.
	 *
	 * @param id - The document id
	 * @param organizationId - Tenant scope
	 * @param to - Target status
	 * @param extra - Columns the transition must also record
	 */
	private async transition(
		id: string,
		organizationId: string,
		to: AdjustmentStatus,
		extra: Partial<TStockAdjustmentSelect>,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
		meta: Record<string, unknown> = {},
	): Promise<TStockAdjustmentSelect> {
		const adjustment = await this.requireDocument(id, organizationId);
		if (!isLegalTransition(adjustment.status, to)) {
			throw new AdjustmentTransitionError(adjustment.status, to);
		}
		const updated = await this.adjustmentRepository.update(id, {
			status: to,
			...extra,
		});
		if (!updated) throw new AdjustmentNotFoundError();
		// Financial-control event (hardening plan D3): every workflow edge is
		// attributable. Fire-and-forget — an audit failure never fails the
		// transition.
		await this.audit.record({
			actor,
			action: `stock_adjustment.${to === 'cancelled' ? 'cancelled' : to}` as 'stock_adjustment.submitted',
			targetType: 'stock_adjustment',
			targetId: id,
			organizationId,
			meta: {
				code: adjustment.code,
				from: adjustment.status,
				to,
				...meta,
			},
		});
		return updated;
	}

	/**
	 * The costs to stamp at approval (PH-ADJ, FU8): every line that adds stock
	 * (counted above the snapshot) gets the approver's price, else its stored
	 * cost, else the balance's average cost.
	 *
	 * @throws {AdjustmentCostMissingError} When a line that adds stock has none
	 */
	private async costsForApproval(
		adjustment: TStockAdjustmentSelect,
		entered: Readonly<Record<string, number>>,
	): Promise<{ lineId: string; unitCost: number }[]> {
		const lines = await this.adjustmentRepository.listLines(adjustment.id);
		const averages = await this.averageCosts(adjustment, lines);
		const result: { lineId: string; unitCost: number }[] = [];
		for (const line of lines) {
			const adds = Number(line.quantityAfter) > Number(line.quantityBefore);
			if (!adds) continue;
			const typed = entered[line.id];
			const cost = typed !== undefined && typed > 0 ? typed : (line.unitCost ?? averages.get(line.id) ?? null);
			if (cost === null || cost <= 0) throw new AdjustmentCostMissingError(await this.productName(requireId(line.productId, 'product')));
			if (cost !== line.unitCost) result.push({ lineId: line.id, unitCost: cost });
		}
		return result;
	}

	/** A product's name for a message (its id when unknown). */
	private async productName(productId: string): Promise<string> {
		const products = await this.products.productsById([productId]);
		return products.get(productId)?.name ?? productId;
	}

	/**
	 * Loads a document and enforces tenant visibility.
	 *
	 * @param id - The document id
	 * @param organizationId - Required tenant, or `undefined` for an admin
	 * @throws {AdjustmentNotFoundError} When absent or out of scope
	 * @remarks
	 * An out-of-scope document is reported as **not found**, not forbidden: the
	 * caller has no business knowing a sibling tenant's document id exists.
	 */
	private async requireDocument(
		id: string,
		organizationId: string | undefined,
	): Promise<TStockAdjustmentSelect> {
		const adjustment = await this.adjustmentRepository.findById(id);
		if (!adjustment) throw new AdjustmentNotFoundError();
		if (
			organizationId !== undefined &&
			adjustment.organizationId !== organizationId
		) {
			throw new AdjustmentNotFoundError();
		}
		return adjustment;
	}

	/**
	 * Snapshots `quantity_before` onto each requested line.
	 *
	 * @param organizationId - The raising tenant
	 * @param adjustmentId - The header the lines belong to
	 * @param inputs - Lines as supplied by the client
	 * @throws {InventoryReferenceError} When a product is unknown or the client sent
	 *   the same item twice for one bin, which would make the result order
	 *   dependent
	 */
	private async buildLines(
		organizationId: string,
		adjustmentId: string,
		warehouseId: string,
		inputs: readonly TAdjustmentLineInput[],
	) {
		const { scopeOrganizationId } = await this.stockService.resolveScope(
			warehouseId,
		);
		const seen = new Set<string>();
		const lines = [];
		for (const input of inputs) {
			const key = `${input.productId}::${input.binId ?? ''}`;
			if (seen.has(key)) {
				// Two lines for one item/bin would make the posted total depend on
				// iteration order; refuse rather than silently collapse them.
				throw new AdjustmentDuplicateLineError(await this.productName(input.productId));
			}
			seen.add(key);

			// The product master lives in the `product` module: validate the id
			// before freezing the line (ADR-0014 / ADR-0026).
			// ERP-0295: products and components are counted from their units, so a
			// quantity line cannot move them. The unit adjustment (decrease picks
			// units -> lost/damaged, increase takes new serials with a cost,
			// `stock_adjustment_item_units`) is not built yet; until it is, only
			// materials are adjusted here.
			const product = await this.products.assertProduct(input.productId);
			if (product.isSerialized) {
				throw new InventoryRuleViolationError('Products and components are adjusted per unit, not by quantity');
			}

			// A bin is a logical reference into the `warehouse` module, and it
			// must be one of the adjusted warehouse's bins: a balance is keyed by
			// warehouse and bin, so a foreign bin would open a phantom balance.
			if (input.binId && !(await this.warehouses.storageInWarehouse(input.binId, warehouseId))) {
				throw new InventoryReferenceError('storage');
			}

			// Snapshot the system's current quantity. Not just for audit: showing
			// the counter what the system believed makes a recount reviewable.
			const current = await this.stockService.balanceFor(
				scopeOrganizationId,
				warehouseId,
				input.productId,
				input.binId ?? null,
			);

			// BE-9-2: an increase puts the item into this warehouse; a material
			// limited to another one is refused here, before posting.
			if (Number(input.quantityAfter) > Number(current?.quantityOnHand ?? '0')) {
				await this.stockService.assertMaterialStorableIn(input.productId, warehouseId);
			}

			lines.push({
				organizationId,
				stockAdjustmentId: adjustmentId,
				productId: input.productId,
				binId: input.binId ?? null,
				quantityBefore: current?.quantityOnHand ?? '0',
				quantityAfter: input.quantityAfter,
				unitCost: input.unitCost ?? null,
				note: input.note ?? null,
			});
		}
		return lines;
	}

	/**
	 * Allocates and formats the next adjustment code (ERP-0009).
	 *
	 * @remarks
	 * Series `stock_adjustment` of the one numbering service (company-wide,
	 * pattern set under document numbering), allocated inside the caller's
	 * transaction.
	 * Uniqueness follows from the sequence — no collision retry needed.
	 * Must be called inside the document's transaction.
	 */
	private async adjustmentCode(
		tx: TTx,
		_organizationId: string,
	): Promise<string> {
		return this.numbering.next('stock_adjustment', tx);
	}
}
/**
 * Narrows a nullable logical id to a string.
 *
 * @remarks
 * `warehouse_id` and `product_id` are nullable plain columns since ADR-0026
 * (cross-module references are always nullable, ADR-0014). A posted adjustment
 * always carries both, so a NULL here means a corrupted row: fail loudly rather
 * than posting a movement against a missing reference.
 *
 * @throws {InventoryReferenceError} When the column is NULL
 */
function requireId(
	value: string | null,
	reference: 'product' | 'warehouse',
): string {
	if (!value) throw new InventoryReferenceError(reference);
	return value;
}
