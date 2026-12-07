import { paginationResult } from '@utils/pagination.util';
import type { TUnitOpening } from '@shared/units/unit-move';
import { businessDateOf } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import { isOutbound } from '../constants/movement-direction';
import type { TPaginationResult } from '@ims-erp/common';
import { DRIZZLE_TOKEN } from '@di/provider';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import type { MovementType, TStockSelect } from '@drizzle/schemas/inventory.schema';
import type {
	IMovementRepository,
	TMovementPaginationRequest,
	TProductMovementSelect,
} from '../contracts/movement.repository.interface';
import type {
	IStockRepository,
	TStockKey,
	TStockPaginationRequest,
} from '../contracts/stock.repository.interface';
import {
	STOCK_REPOSITORY_TOKEN,
	MOVEMENT_REPOSITORY_TOKEN,
} from '../constants/di';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '@app/product/constants/di';
import type { ExportedProductService } from '@app/product/services/exported-product.service';
import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';
import {
	InventoryReferenceError,
	InventoryRuleViolationError,
	ManualStockError,
	MovementAlreadyReversedError,
	MovementNotFoundError,
} from '../errors/inventory.errors';
import { COMPONENT_UNIT_REPOSITORY_TOKEN, MATERIAL_REPOSITORY_TOKEN, SERIAL_UNIT_SERVICE_TOKEN } from '../constants/di';
import type { IComponentUnitRepository } from '../contracts/catalog.repository.interface';
import type { TUnitBalance } from '@shared/units/unit-move';
import type { IMaterialRepository } from '../contracts/catalog.repository.interface';
import { StorageWarehouseMismatchError } from '../errors/catalog.errors';
import type { SerialUnitService } from './serial-unit.service';
import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import type { TTx } from '@drizzle/types';
import { applyMovementCost, type TCostState } from '../utils/moving-average';
import { INVENTORY_NUMBERING_SERVICE_TOKEN } from '../constants/di';
import type { InventoryNumberingService } from './inventory-numbering.service';

import { AuditWriter } from '@shared/audit';
import { storedImageUrl } from '@shared/media';
import { type IObjectStorage, OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';

/** One balance row decorated with readable item and warehouse names. */
export type TStockBalanceWithNames = Omit<TStockSelect, 'materialId'> & {
	/** Null on a product or component row. */
	materialId: string | null;
	/** ERP-0295: the catalog of the row; a product or component row is counted from its units. */
	itemType: 'product' | 'component' | 'material';
	/** Catalog item id (the material id for a material row). */
	productId: string;
	/** Resolved item name; `null` when the item is archived or unknown. */
	itemName: string | null;
	/** Resolved warehouse name; `null` when the warehouse is archived or unknown. */
	warehouseName: string | null;
	/** Item photo URL; `null` when the item has no photo or is unknown. */
	imageUrl: string | null;
};

/** One movement row decorated with readable item and warehouse names. */
export type TStockMovementWithNames = TProductMovementSelect & {
	itemName: string | null;
	warehouseName: string | null;
	/** Item photo URL; `null` when the item has no photo or is unknown. */
	imageUrl: string | null;
};

/** Movement types that decrease stock. Every other type increases it. */
export { isOutbound } from '../constants/movement-direction';

/** Input for appending one movement. */
export type TPostMovementInput = {
	/** The **acting** organization — who is doing it. Recorded on the ledger. */
	actorOrganizationId: string | null;
	warehouseId: string;
	binId?: string | null;
	/** Catalog item moved (ERP-0296: was `productId`); its catalog is `itemType`. */
	itemId: string;
	movementType: MovementType;
	/** Always positive; direction comes from {@link isOutbound}. */
	quantity: string;
	occurredAt?: Date;
	referenceType?: string | null;
	referenceId?: string | null;
	createdBy?: string | null;
	notes?: string | null;
	/** Required for transfer types by a schema CHECK. */
	targetWarehouseId?: string | null;
	/**
	 * Inbound unit cost in IDR minor units (ADR-0011 §5). Omitted inbound
	 * movements are valued at the current average; outbound movements always
	 * leave at the average.
	 */
	unitCost?: number | null;
	/**
	 * B-13: an inbound movement in `damaged` condition becomes damaged stock
	 * (on hand, never available). Outbound movements ignore it: a return to the
	 * supplier takes damaged stock first, everything else sellable stock only.
	 */
	condition?: 'good' | 'damaged';
	/**
	 * ADR-0036 (ERP-0292): the catalog of `itemId` when the caller knows it. A
	 * material posts its balance with `material_id` and the movement with the
	 * catalog pair; callers that still pass a bare product id leave both empty
	 * until phase I6.
	 */
	itemType?: 'product' | 'component' | 'material';
};

/** Outbound types that take damaged stock first (B-13): goods back to the supplier. */
const DAMAGED_FIRST_TYPES: readonly string[] = ['return_out'];

/** A movement plus the balance it produced. */
export type TPostedMovement = {
	movement: TProductMovementSelect;
	/** Null for a product or component movement: their stock is the count of `in_stock` units (ERP-0295). */
	balance: TStockSelect | null;
	/** The balance scope the row lives in (the warehouse's, not the caller's). */
	scopeOrganizationId: string | null;
};

/** A manual receipt or issue from the stock screens (B-29). */
export type TManualMovementInput = Omit<TPostMovementInput, 'movementType' | 'unitCost' | 'targetWarehouseId'> & {
	/** The project the stock is for; recorded as `reference_type = 'project'`. */
	projectId?: string | null;
	/** One serial per unit for a serialized product. */
	serialNumbers?: readonly string[];
};

/**
 * Stock ledger and balance service.
 *
 * @remarks
 * **The scope rule.** A balance's `organization_id` is derived from the
 * *warehouse*, not the caller:
 * - organization-owned warehouse → balance rows carry that warehouse's
 *   `organization_id` (per-organization stock, isolated);
 * - global warehouse (`organization_id IS NULL`) → a single balance row with
 *   `organization_id = NULL`, **shared by every organization**.
 *
 * The second case is deliberate: a global warehouse is one shared physical
 * space, so its quantity is shared too. It is the one place in this codebase
 * where isolation is intentionally *not* by caller — see
 * {@link resolveScope}. The movement row still records the acting organization
 * and user, so the ledger keeps attribution even when the balance is shared.
 *
 * **Balance maintenance is incremental and atomic.** `postMovement` writes the
 * movement and applies the delta in one transaction, and the delta is applied by
 * a database `ON CONFLICT … DO UPDATE` (never read-then-write), so concurrent
 * posts cannot lose an update. {@link recomputeFromLedger} is the repair path
 * and the test oracle: after any sequence of posts and reversals, the
 * incrementally maintained balances must equal the recomputed ones.
 */
@injectable()
export class StockService {
	constructor(
		@inject(MOVEMENT_REPOSITORY_TOKEN)
		private readonly movementRepository: IMovementRepository,
		@inject(STOCK_REPOSITORY_TOKEN)
		private readonly balanceRepository: IStockRepository,
		/**
		 * Name resolution and existence checks for the warehouses a movement
		 * names. The warehouse estate lives in the `warehouse` module (ADR-0026),
		 * so this module asks its facade rather than reading `warehouse.*`.
		 */
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses: Pick<
			ExportedWarehouseService,
			'warehouseExists' | 'organizationScope' | 'getNameMap' | 'idsInScope'
		>,
		/** Name resolution for stock-row decoration. */
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly products: Pick<ExportedProductService, 'productsById' | 'getNameMap' | 'productUnitBalances'>,
		/** Turns a stored photo key into a URL for the same rows. */
		@inject(OBJECT_STORAGE_TOKEN)
		private readonly storage: Pick<IObjectStorage, 'presignGet'>,
		/**
		 * ERP-0009 numbering authority: movement codes are sequence-allocated
		 * inside the posting transaction (hardening plan D4), replacing the
		 * former random-suffix scheme.
		 */
		@inject(INVENTORY_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: Pick<InventoryNumberingService, 'next'>,
		/** Fire-and-forget audit writer (hardening plan D3). */
		private readonly audit: AuditWriter,
		/**
		 * The live Drizzle handle, for the service-owned transaction boundary.
		 *
		 * @remarks
		 * `architecture.md` puts transaction ownership in services: the
		 * repositories accept an optional transaction handle so a movement and
		 * its balance commit as one unit.
		 */
		@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase,
		/** B-29: serial units a manual receipt or issue moves; optional for older tests. */
		@inject(SERIAL_UNIT_SERVICE_TOKEN)
		private readonly serials?: Pick<SerialUnitService, 'issueUnits' | 'receiveManualUnits' | 'averageCostOf'>,
		/** B-29: the project a manual movement names (repository-only facade). */
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN)
		private readonly projects?: Pick<ProjectLookupService, 'getProject' | 'activeProjectOptions'>,
		/** BE-9-2: the material storage warehouse guard; optional for older tests. */
		@inject(MATERIAL_REPOSITORY_TOKEN)
		private readonly materials?: Pick<IMaterialRepository, 'findById'>,
		/** ERP-0295: component stock is counted from the component units; optional for older tests. */
		@inject(COMPONENT_UNIT_REPOSITORY_TOKEN)
		private readonly componentUnits?: Pick<IComponentUnitRepository, 'unitBalances'>,
	) {}

	/**
	 * Whether stock of the item may enter the warehouse (BE-9-2).
	 *
	 * @remarks
	 * Only a material can be limited: an id that is not a live material (a
	 * product, a component, an archived material) is always storable. A
	 * material with `storage_warehouse_id = null` may go anywhere.
	 *
	 * @returns The storage warehouse id that refuses it, or `null` when it may enter
	 */
	private async storageConflict(materialId: string, warehouseId: string): Promise<string | null> {
		if (!this.materials) return null;
		const material = await this.materials.findById(materialId);
		if (!material?.storageWarehouseId || material.storageWarehouseId === warehouseId) return null;
		return material.storageWarehouseId;
	}

	/** Boolean form of {@link assertMaterialStorableIn}, for import row checks. */
	async materialStorableIn(materialId: string, warehouseId: string): Promise<boolean> {
		return (await this.storageConflict(materialId, warehouseId)) === null;
	}

	/**
	 * The BE-9-2 guard: a material limited to one storage warehouse cannot be
	 * put into another one.
	 *
	 * @remarks
	 * {@link postMovement} calls it for every inbound movement (receipt, goods
	 * receipt, adjustment increase, return in, transfer in) and for the target
	 * of a transfer, so no write path can skip it. Reversals do not: they undo a
	 * movement where it happened.
	 *
	 * @throws {StorageWarehouseMismatchError} With the storage warehouse name
	 */
	async assertMaterialStorableIn(materialId: string, warehouseId: string): Promise<void> {
		const storage = await this.storageConflict(materialId, warehouseId);
		if (storage === null) return;
		const names = await this.warehouses.getNameMap([storage]);
		throw new StorageWarehouseMismatchError(names.get(storage) ?? storage);
	}

	/** Active projects for the manual stock screens' project picker (B-29). */
	projectOptions(search?: string) {
		return this.projects ? this.projects.activeProjectOptions(search) : Promise.resolve([]);
	}

	/**
	 * Posts a manual receipt or issue from the stock screens (B-29, KF-G1).
	 *
	 * @remarks
	 * - A `projectId` must name a live project; the movement then carries
	 *   `reference_type = 'project'` and `reference_id = projectId`, and a
	 *   posted issue counts as that project's material cost.
	 * - A serialized product needs one serial per unit (whole quantity). An
	 *   issue moves `in_stock` units of this warehouse to `issued`; a receipt
	 *   brings `issued` units back or registers new ones.
	 * - The movement, its balance and the serial changes commit together.
	 *
	 * Accounting is not posted here (as before for manual movements); the
	 * posting rule for project material is a finance task.
	 *
	 * @throws {ManualStockError} serials or project do not fit
	 * @throws {InsufficientStockError} an issue would go below zero
	 */
	async postManual(kind: 'receipt' | 'issue', input: TManualMovementInput): Promise<TPostedMovement> {
		const product = (await this.products.productsById([input.itemId])).get(input.itemId);
		if (!product) throw new InventoryReferenceError('product');
		// ERP-0295: the body names the catalog; the item must be of that catalog.
		if (input.itemType && product.productKind !== input.itemType) {
			throw new InventoryRuleViolationError(`"${product.sku}" is not a ${input.itemType}`);
		}
		const serials = [...new Set((input.serialNumbers ?? []).map((serial) => serial.trim()).filter(Boolean))];
		if (product.isSerialized) {
			const units = Number(input.quantity);
			if (!Number.isInteger(units) || serials.length !== units) {
				throw new ManualStockError('serialsRequired', { count: Number.isInteger(units) ? units : 0 });
			}
		} else if (serials.length > 0) {
			throw new ManualStockError('serialsNotAllowed');
		}
		if (input.projectId) {
			// Only an active project takes material; closed or cancelled ones are refused.
			const project = await this.projects?.getProject(input.projectId);
			if (!project || project.status !== 'active') throw new ManualStockError('projectNotFound');
		}
		const { projectId, serialNumbers: _serials, ...rest } = input;
		return this.database.transaction(async (tx) => {
			const posted = await this.postMovement(
				{
					...rest,
					itemType: product.productKind as 'product' | 'component' | 'material',
					movementType: kind,
					// ERP-0295 specific identification: an issue is valued at the units it
					// takes, a receipt at the model's purchase price (an issued unit that
					// comes back keeps its own cost).
					unitCost:
						serials.length === 0 || !this.serials
							? undefined
							: kind === 'issue'
								? await this.serials.averageCostOf(product.id, serials)
								: product.purchasePrice,
					referenceType: projectId ? 'project' : (rest.referenceType ?? null),
					referenceId: projectId ?? rest.referenceId ?? null,
				},
				tx,
			);
			if (serials.length > 0 && this.serials) {
				const unit = { warehouseId: input.warehouseId, movementId: posted.movement.id };
				if (kind === 'issue') {
					const { missing } = await this.serials.issueUnits(product.id, serials, unit, tx);
					if (missing.length > 0) throw new ManualStockError('serialsUnavailable', { serials: missing.join(', ') });
				} else {
					await this.serials.receiveManualUnits(
						product.id,
						serials,
						{
							...unit,
							binId: input.binId ?? null,
							acquiredOn: businessDateOf(posted.movement.occurredAt),
							unitCost: posted.movement.unitCost,
						},
						tx,
					);
				}
			}
			return posted;
		});
	}

	/** Fetches one page of the movement ledger, with item/warehouse names. */
	async paginateMovements(
		request: TMovementPaginationRequest,
	): Promise<TPaginationResult<TStockMovementWithNames>> {
		const result = await this.movementRepository.paginate(request);
		const names = await this.resolveNames(
			result.data.flatMap((row) => [row.productId, row.warehouseId]),
		);
		return {
			...result,
			data: result.data.map((row) => ({
				...row,
				itemName: row.productId ? (names.items.get(row.productId)?.name ?? null) : null,
				warehouseName: row.warehouseId ? (names.warehouses.get(row.warehouseId) ?? null) : null,
				imageUrl: storedImageUrl(
					this.storage,
				row.productId ? (names.items.get(row.productId)?.imageObjectKey ?? null) : null,
				),
			})),
		};
	}

	/**
	 * One page of stock rows with names (ERP-0295).
	 *
	 * @remarks
	 * Materials come from `stocks`; products and components are counted from
	 * their units on hand (`in_stock` + `damaged`, valued at the units' own
	 * cost), so every kind shows on the stock list. Unit rows live in two other
	 * tables (one in the product module), so the page is merged and sorted in
	 * memory over the filtered rows. Unit rows sit in global warehouses
	 * (ADR-0031), so a tenant-only request without shared rows gets none.
	 */
	async paginateBalances(
		request: TStockPaginationRequest,
	): Promise<TPaginationResult<TStockBalanceWithNames>> {
		const { page, limit } = request;
		const materialRows = (await this.balanceRepository.paginate({ ...request, page: 1, limit: Number.MAX_SAFE_INTEGER })).data;
		const withUnits = request.scopeOrganizationId === null || request.includeShared;
		const filter = {
			warehouseId: request.warehouseId,
			binId: request.binId,
			modelIds: request.productId ? [request.productId] : undefined,
		};
		const [productUnits, componentUnits] = withUnits
			? await Promise.all([
					this.products.productUnitBalances(filter),
					this.componentUnits ? this.componentUnits.unitBalances(filter) : Promise.resolve([] as TUnitBalance[]),
				])
			: [[], []];
		const rows: Array<Omit<TStockSelect, 'materialId'> & { materialId: string | null; itemType: 'product' | 'component' | 'material'; productId: string }> = [
			...materialRows.map((row) => ({ ...row, itemType: 'material' as const, productId: row.materialId })),
			...productUnits.map((row) => StockService.unitRow('product', row)),
			...componentUnits.map((row) => StockService.unitRow('component', row)),
		];
		const sort = request.sort ?? 'updatedAt';
		const direction = request.order === 'asc' ? 1 : -1;
		const value = (row: (typeof rows)[number]): number => {
			const raw = row[sort];
			return raw instanceof Date ? raw.getTime() : raw === null ? 0 : Number(raw);
		};
		rows.sort((x, y) => (value(x) - value(y)) * direction || x.id.localeCompare(y.id));
		const pageRows = rows.slice((page - 1) * limit, page * limit);
		const names = await this.resolveNames(pageRows.flatMap((row) => [row.productId, row.warehouseId]));
		return paginationResult(
			{ page, limit },
			rows.length,
			pageRows.map((row) => ({
				...row,
				itemName: names.items.get(row.productId)?.name ?? null,
				warehouseName: row.warehouseId ? (names.warehouses.get(row.warehouseId) ?? null) : null,
				imageUrl: storedImageUrl(this.storage, names.items.get(row.productId)?.imageObjectKey ?? null),
			})),
		);
	}

	/** A unit-counted stock row in the balance shape (synthetic id: kind, model, warehouse, storage). */
	private static unitRow(
		itemType: 'product' | 'component',
		row: TUnitBalance,
	): Omit<TStockSelect, 'materialId'> & { materialId: null; itemType: 'product' | 'component'; productId: string } {
		const onHand = row.onHand;
		return {
			id: `${itemType}:${row.modelId}:${row.warehouseId}:${row.binId ?? ''}`,
			organizationId: null,
			materialId: null,
			productId: row.modelId,
			itemType,
			warehouseId: row.warehouseId,
			binId: row.binId,
			quantityOnHand: normalizeQuantity(onHand),
			quantityReserved: '0.000',
			quantityDamaged: normalizeQuantity(row.damaged),
			quantityAvailable: normalizeQuantity(onHand - row.damaged),
			averageCost: onHand === 0 ? 0 : Math.round(row.totalValue / onHand),
			totalValue: row.totalValue,
			lastMovementAt: row.updatedAt,
			createdAt: row.createdAt,
			updatedAt: row.updatedAt,
		};
	}

	/**
	 * Batch-resolves item and warehouse names for the given ids, in two
	 * queries regardless of page size. Unknown ids are absent from the maps.
	 */
	private async resolveNames(ids: Array<string | null>): Promise<{
		items: Map<string, { name: string; imageObjectKey: string | null }>;
		warehouses: Map<string, string>;
	}> {
		const unique = [...new Set(ids.flatMap((id) => (id ? [id] : [])))];
		if (unique.length === 0) {
			return { items: new Map(), warehouses: new Map() };
		}
		const [items, warehouses] = await Promise.all([
			this.products.productsById(unique),
			this.warehouses.getNameMap(unique),
		]);
		return {
			items: new Map(
				[...items].map(([id, product]) => [
					id,
					{ name: product.name, imageObjectKey: product.imageObjectKey },
				]),
			),
			warehouses,
		};
	}

	/**
	 * Rejects a client-supplied warehouse that is not live (BE-8-3).
	 *
	 * @param warehouseId - The warehouse the request names
	 * @throws {InventoryReferenceError} `warehouse.notFound` when the warehouse
	 *   is absent or soft-deleted
	 *
	 * @remarks
	 * Called from the controller for the actor-driven flows (receipt, issue,
	 * adjustment posting). With one organization (ADR-0031) every live
	 * warehouse is available to it, so the former organization-link check is
	 * gone; the not-found semantics stay. Internal writers — the borrowing
	 * engine moving a unit back to `line.origin_warehouse_id`, seeded opening
	 * stock — skip this on purpose: they act on custody the system itself set up.
	 */
	async assertWarehouseLive(warehouseId: string): Promise<void> {
		const warehouse = await this.warehouses.warehouseExists(warehouseId);
		if (!warehouse) throw new InventoryReferenceError('warehouse', 'warehouse.notFound');
	}

	/**
	 * Resolves the balance scope a warehouse belongs to.
	 *
	 * @param warehouseId - The warehouse being moved in or out of
	 * @returns The `organizationId` the warehouse's balances carry
	 * @throws {InventoryReferenceError} When the warehouse is absent or archived
	 */
	async resolveScope(
		warehouseId: string,
	): Promise<{ scopeOrganizationId: string | null }> {
		const scope = await this.warehouses.organizationScope(warehouseId);
		if (!scope.found) throw new InventoryReferenceError('warehouse', 'warehouse.notFound');
		// The warehouse's own scope decides. NOT the caller's organization:
		// posting into a global warehouse contributes to the SHARED balance.
		return { scopeOrganizationId: scope.organizationId };
	}

	/**
	 * Reads one balance row.
	 *
	 * @param scopeOrganizationId - The warehouse-derived scope, not the caller's
	 * @param warehouseId - The warehouse
	 * @param productId - The item
	 * @param binId - The bin, or `null` for unassigned stock
	 */
	balanceFor(
		scopeOrganizationId: string | null,
		warehouseId: string,
		productId: string,
		binId: string | null,
	): Promise<TStockSelect | null> {
		return this.balanceRepository.findByKey({
			scopeOrganizationId,
			productId,
			warehouseId,
			binId,
		});
	}

	/**
	 * Appends a movement and applies its delta to the balance, atomically.
	 *
	 * @param input - The movement to post
	 * @param tx - An outer transaction to join.
	 * @returns The movement and the resulting balance
	 * @throws {InventoryReferenceError} When the warehouse is absent
	 * @throws {InsufficientStockError} When an outbound move would go below zero
	 *
	 * @remarks
	 * `tx` exists for callers that must commit the movement **with** something
	 * else. The borrowing flow is the only one today: issuing a unit writes the
	 * unit's custody, the ledger row, the balance delta, and the timeline event
	 * and none of those may commit alone. Passing an outer handle makes this
	 * method join that transaction instead of opening a nested one (Drizzle
	 * would treat a nested `database.transaction` as a savepoint, so a rollback
	 * of the outer unit-of-work would not undo a committed movement).
	 */
	async postMovement(
		input: TPostMovementInput,
		tx?: TTx,
	): Promise<TPostedMovement> {
		const { scopeOrganizationId } = await this.resolveScope(input.warehouseId);
		const outbound = isOutbound(input.movementType);
		// BE-9-2: a material limited to one warehouse only ever enters that one.
		if (input.itemType === undefined || input.itemType === 'material') {
			if (!outbound) await this.assertMaterialStorableIn(input.itemId, input.warehouseId);
			if (input.targetWarehouseId) await this.assertMaterialStorableIn(input.itemId, input.targetWarehouseId);
		}
		const occurredAt = input.occurredAt ?? new Date();
		// ERP-0295 (owner decision 2026-12-07): products and components are
		// valued by specific identification and counted as `in_stock` units, so
		// their movements are ledger rows only; `stocks` holds materials.
		if (input.itemType === 'product' || input.itemType === 'component') {
			return this.postUnitMovement(input, scopeOrganizationId, occurredAt, tx);
		}
		const key: TStockKey = {
			scopeOrganizationId,
			productId: input.itemId,
			warehouseId: input.warehouseId,
			binId: input.binId ?? null,
		};

		// One transaction for the movement and its balance (architecture.md:
		// services own transaction boundaries). A failure in either must not
		// leave a posted movement with no matching balance, or vice versa —
		// that divergence is exactly what recomputeFromLedger would have to
		// repair later.
		const run = async (handle: TTx): Promise<TPostedMovement> => {
			// The balance row is locked for the cost update (ADR-0011 §5).
			// Negative stock is refused by `applyDelta` itself: the conditional
			// UPDATE runs under a FOR UPDATE row lock, so the check cannot race
			// (hardening plan Phase I-1 / D2); InsufficientStockError rolls this
			// transaction back, leaving no movement row behind.
			const locked = await this.balanceRepository.lockForCost(key, handle);
			const cost = applyMovementCost(costState(locked), {
				outbound,
				quantity: input.quantity,
				unitCost: outbound ? null : input.unitCost,
			});
			// B-13: how much of this movement is damaged stock.
			const damagedPart = !outbound
				? input.condition === 'damaged'
					? normalizeQuantity(Number(input.quantity))
					: '0.000'
				: DAMAGED_FIRST_TYPES.includes(input.movementType)
					? normalizeQuantity(Math.min(Number(input.quantity), Number(locked.quantityDamaged ?? '0')))
					: '0.000';

			// Sequence-allocated code (ERP-0009, hardening plan D4): allocated
			// inside this transaction, so a rollback releases the number (an
			// accepted gap) and concurrent posts get strictly distinct codes
			// without any retry loop. Global-warehouse movements share the
			// null-scope sequence, mirroring the balance scope rule.
			const code = await this.movementCode(handle, input.actorOrganizationId);
			const movement = await this.movementRepository.create(
				{
					organizationId: input.actorOrganizationId,
					code,
					movementType: input.movementType,
					// ERP-0295: only materials reach this path (`stocks` is material-only).
					catalogItemType: 'material',
					catalogItemId: input.itemId,
					warehouseId: input.warehouseId,
					binId: input.binId ?? null,
					targetWarehouseId: input.targetWarehouseId ?? null,
					quantity: input.quantity,
					damagedQuantity: damagedPart,
					unitCost: cost.unitCost,
					referenceType: input.referenceType ?? null,
					referenceId: input.referenceId ?? null,
					status: 'posted',
					occurredAt,
					createdBy: input.createdBy ?? null,
					notes: input.notes ?? null,
				},
				handle,
			);

			const balance = await this.balanceRepository.applyDelta(
				key,
				{
					quantity: outbound ? negate(input.quantity) : input.quantity,
					occurredAt,
					damagedQuantity: outbound ? negate(damagedPart) : damagedPart,
				},
				handle,
			);
			await this.balanceRepository.setCost(key, cost, handle);

			return {
				movement,
				balance: { ...balance, averageCost: cost.averageCost, totalValue: cost.totalValue },
				scopeOrganizationId,
			};
		};

		return (tx ? run(tx) : this.database.transaction(run)).then(
			async (posted) => {
				// Per-operation ledger audit (hardening plan D3): one entry per
				// postMovement invocation, NOT per ledger row — the ledger itself
				// is the row-level trail. Fire-and-forget.
				await this.audit.record({
					actor: { userId: input.createdBy ?? 'system' },
					action: 'stock.posted',
					targetType: 'stock_movement',
					targetId: posted.movement.id,
					organizationId: input.actorOrganizationId,
					meta: {
						code: posted.movement.code,
						movementType: input.movementType,
						productId: input.itemId,
						warehouseId: input.warehouseId,
						binId: input.binId ?? null,
						quantity: input.quantity,
						referenceType: input.referenceType ?? null,
						referenceId: input.referenceId ?? null,
					},
				});
				return posted;
			},
		);
	}

	/**
	 * A product or component movement: the ledger row only, valued at the
	 * given unit cost (inbound) or, for an outbound move, at the cost of the
	 * units it takes (set by `SerialUnitService` once they moved).
	 */
	private async postUnitMovement(
		input: TPostMovementInput,
		scopeOrganizationId: string | null,
		occurredAt: Date,
		tx?: TTx,
	): Promise<TPostedMovement> {
		const outbound = isOutbound(input.movementType);
		const run = async (handle: TTx): Promise<TPostedMovement> => {
			const movement = await this.movementRepository.create(
				{
					organizationId: input.actorOrganizationId,
					code: await this.movementCode(handle, input.actorOrganizationId),
					movementType: input.movementType,
					catalogItemType: input.itemType ?? null,
					catalogItemId: input.itemId,
					warehouseId: input.warehouseId,
					binId: input.binId ?? null,
					targetWarehouseId: input.targetWarehouseId ?? null,
					quantity: input.quantity,
					damagedQuantity: !outbound && input.condition === 'damaged' ? normalizeQuantity(Number(input.quantity)) : '0.000',
					unitCost: input.unitCost ?? 0,
					referenceType: input.referenceType ?? null,
					referenceId: input.referenceId ?? null,
					status: 'posted',
					occurredAt,
					createdBy: input.createdBy ?? null,
					notes: input.notes ?? null,
				},
				handle,
			);
			return { movement, balance: null, scopeOrganizationId };
		};
		const posted = await (tx ? run(tx) : this.database.transaction(run));
		await this.audit.record({
			actor: { userId: input.createdBy ?? 'system' },
			action: 'stock.posted',
			targetType: 'stock_movement',
			targetId: posted.movement.id,
			organizationId: input.actorOrganizationId,
			meta: {
				code: posted.movement.code,
				movementType: input.movementType,
				productId: input.itemId,
				itemType: input.itemType ?? null,
				warehouseId: input.warehouseId,
				quantity: input.quantity,
				referenceType: input.referenceType ?? null,
				referenceId: input.referenceId ?? null,
			},
		});
		return posted;
	}

	/**
	 * Reverses a posted movement by appending an opposing row.
	 *
	 * @param movementId - The movement to reverse
	 * @param actorOrganizationId - Who is reversing it
	 * @param createdBy - The acting user id, if known
	 * @returns The reversal movement and the resulting balance
	 * @throws {MovementNotFoundError} When the movement is absent
	 * @throws {MovementAlreadyReversedError} When it was already reversed
	 */
	async reverseMovement(
		movementId: string,
		actorOrganizationId: string,
		createdBy?: string | null,
	): Promise<TPostedMovement> {
		const original = await this.movementRepository.findById(movementId);
		if (!original) throw new MovementNotFoundError();
		if (original.status !== 'posted') {
			throw new MovementAlreadyReversedError();
		}

		// Guard before claiming, so the common case gets a clear 409 rather
		// than relying on the status flip to be the only signal.
		const existing = await this.movementRepository.findReversalOf(movementId);
		if (existing) throw new MovementAlreadyReversedError();
		// ERP-0295: a product or component movement moved units; undoing it is a
		// unit document (return, adjustment), never a quantity reversal.
		if (original.catalogItemType === 'product' || original.catalogItemType === 'component') {
			throw new InventoryRuleViolationError('A product or component movement cannot be reversed; post the opposite unit document instead');
		}

		// Decide the direction BEFORE claiming. `claimForReversal` returns the
		// updated row, and a repository is free to hand back a live reference
		// whose fields it has just changed — reading `original` afterwards would
		// then describe the REVERSED row, not the movement being reversed.
		const originalOutbound = isOutbound(original.movementType);
		const occurredAt = new Date();
		const { scopeOrganizationId } = await this.resolveScope(
			original.warehouseId,
		);
		const key: TStockKey = {
			scopeOrganizationId,
			productId: original.productId,
			warehouseId: original.warehouseId,
			binId: original.binId,
		};

		// The reversal mirrors the original: reversing an issue is an increase,
		// reversing a receipt is a decrease. Deriving the type rather than
		// copying it keeps `isOutbound` honest for anything that reads the
		// reversal row later.
		const reversalType: MovementType = originalOutbound
			? 'adjustment_in'
			: 'adjustment_out';

		// Claim, guard, reversal row, and balance delta are ONE unit of work.
		// The claim lives inside the transaction on purpose: if the guard or the
		// balance write fails, the rollback returns the original to `posted`
		// automatically, so a refused reversal leaves no trace and stays
		// retryable. Claiming outside would need a compensating update.
		return this.database.transaction(async (tx) => {
			// Conditional update: of two concurrent reversals exactly one wins.
			const claimed = await this.movementRepository.claimForReversal(
				movementId,
				tx,
			);
			if (!claimed) throw new MovementAlreadyReversedError();

			// A reversal is a movement like any other, so it obeys the same rule:
			// it may not take the balance below zero. Reversing a receipt for
			// stock that has since been issued is NOT allowed — the correct
			// repair is to issue again or to adjust, not to invent negative
			// stock. Enforcement lives in `applyDelta` (row-locked conditional
			// update); the insufficient-stock error rolls this transaction back,
			// which also releases the reversal claim (see comment above). The
			// lock here reads the cost state the reversal restores.
			const locked = await this.balanceRepository.lockForCost(key, tx);

			// The reversal carries the original's cost, so the value it added
			// (or took) comes back out (or in) exactly.
			const cost = applyMovementCost(costState(locked), {
				outbound: !originalOutbound,
				quantity: original.quantity,
				unitCost: original.unitCost,
			});

			const reversal = await this.movementRepository.create(
				{
					organizationId: actorOrganizationId,
					code: await this.movementCode(tx, actorOrganizationId),
					movementType: reversalType,
					catalogItemType: original.catalogItemType,
					catalogItemId: original.catalogItemId,
					warehouseId: original.warehouseId,
					binId: original.binId,
					targetWarehouseId: null,
					quantity: original.quantity,
					// B-13: a reversal moves the same damaged part back.
					damagedQuantity: original.damagedQuantity ?? '0',
					unitCost: cost.unitCost,
					referenceType: 'reversal',
					referenceId: original.id,
					status: 'posted',
					occurredAt,
					createdBy: createdBy ?? null,
					notes: `Reversal of movement ${original.code}`,
				},
				tx,
			);

			const balance = await this.balanceRepository.applyDelta(
				key,
				{
					quantity: originalOutbound
						? original.quantity
						: negate(original.quantity),
					occurredAt,
					damagedQuantity: originalOutbound
						? (original.damagedQuantity ?? '0')
						: negate(original.damagedQuantity ?? '0'),
				},
				tx,
			);
			await this.balanceRepository.setCost(key, cost, tx);

			return {
				movement: reversal,
				balance: { ...balance, averageCost: cost.averageCost, totalValue: cost.totalValue },
				scopeOrganizationId,
			};
		}).then(async (reversed) => {
			await this.audit.record({
				actor: { userId: createdBy ?? 'system' },
				action: 'stock.reversed',
				targetType: 'stock_movement',
				targetId: reversed.movement.id,
				organizationId: actorOrganizationId,
				meta: {
					code: reversed.movement.code,
					reversalOf: original.code,
					reversalOfId: original.id,
					movementType: reversalType,
					productId: original.productId,
					warehouseId: original.warehouseId,
					quantity: original.quantity,
				},
			});
			return reversed;
		});
	}

	/**
	 * Rebuilds balances from the ledger for one scope.
	 *
	 * @remarks
	 * The repair operation *and* the test oracle. Derived purely from
	 * `movements`, so it is idempotent: running it twice yields the same
	 * rows as running it once, and it overwrites rather than accumulating.
	 *
	 * A key whose ledger total is zero has its balance row removed, so a fully
	 * reversed pair leaves no empty balance behind.
	 *
	 * @param scopeOrganizationId - `null` rebuilds the shared/global scope
	 * @returns How many balance rows were written or removed
	 */
	async recomputeFromLedger(
		scopeOrganizationId: string | null,
	): Promise<{ written: number; removed: number }> {
		const warehouseIds = await this.warehouses.idsInScope(scopeOrganizationId);
		const totals = await this.movementRepository.ledgerTotals(warehouseIds);
		const existing = await this.balanceRepository.listByScope(
			scopeOrganizationId,
		);

		const byKey = new Map(
			totals.map((total) => [
				keyOf(total.productId, total.warehouseId, total.binId),
				total.quantity,
			]),
		);

		let written = 0;
		for (const total of totals) {
			const quantity = Number(total.quantity ?? '0');
			const key: TStockKey = {
				scopeOrganizationId,
				productId: total.productId,
				warehouseId: total.warehouseId,
				binId: total.binId,
			};
			if (quantity === 0) {
				if (await this.balanceRepository.remove(key)) written += 1;
				continue;
			}
			await this.balanceRepository.setQuantity(
				key,
				normalizeQuantity(quantity),
				null,
				undefined,
				// B-13: damaged units are rebuilt from the ledger too.
				normalizeQuantity(Number(total.damaged ?? '0')),
			);
			written += 1;
		}

		// Rows that exist but have no ledger entry at all are stale.
		let removed = 0;
		for (const row of existing) {
			if (!row.warehouseId) continue;
			if (byKey.has(keyOf(row.materialId, row.warehouseId, row.binId))) continue;
			if (
				await this.balanceRepository.remove({
					scopeOrganizationId,
					productId: row.materialId,
					warehouseId: row.warehouseId,
					binId: row.binId,
				})
			) {
				removed += 1;
			}
		}

		// Cost is path-dependent, so it is replayed in posting order rather than
		// summed (ADR-0011 §5).
		const costs = new Map<string, TCostState & { key: TStockKey }>();
		for (const row of await this.movementRepository.ledgerRows(warehouseIds)) {
			const id = keyOf(row.productId, row.warehouseId, row.binId);
			const state = costs.get(id) ?? {
				key: { scopeOrganizationId, productId: row.productId, warehouseId: row.warehouseId, binId: row.binId },
				quantity: '0',
				averageCost: 0,
				totalValue: 0,
			};
			const outbound = isOutbound(row.movementType);
			const next = applyMovementCost(state, { outbound, quantity: row.quantity, unitCost: row.unitCost });
			const quantity = Number(state.quantity) + (outbound ? -1 : 1) * Number(row.quantity);
			costs.set(id, { ...state, ...next, quantity: normalizeQuantity(quantity) });
		}
		for (const [id, state] of costs) {
			if (Number(byKey.get(id) ?? '0') === 0) continue;
			await this.balanceRepository.setCost(state.key, state);
		}

		return { written, removed };
	}

	/**
	 * Allocates and formats the next movement code (ERP-0009).
	 *
	 * @remarks
	 * Must be called inside the movement's transaction so the allocation
	 * commits/rolls back with the document. `organizationId` may be `null`
	 * for global warehouses — those share one null-scope sequence, mirroring
	 * the balance scope rule.
	 */
	/**
	 * ERP-0295 (BE-9-1 "opening value"): a unit created outside a document
	 * (Add unit, create with a first unit, catalog import) enters the ledger as
	 * a one-piece `receipt` at its unit cost, with its `movement_units` row.
	 */
	async postUnitOpening(input: TUnitOpening, tx?: TTx): Promise<string> {
		const posted = await this.postMovement(
			{
				actorOrganizationId: null,
				warehouseId: input.warehouseId,
				binId: input.binId,
				itemId: input.itemId,
				itemType: input.itemType,
				movementType: 'receipt',
				quantity: '1',
				unitCost: input.unitCost,
				referenceType: 'unit_opening',
				referenceId: input.unitId,
				createdBy: input.createdBy,
				notes: 'Stok awal unit',
			},
			tx,
		);
		await this.movementRepository.recordUnits(
			posted.movement.id,
			[
				{
					productUnitId: input.itemType === 'product' ? input.unitId : null,
					componentUnitId: input.itemType === 'component' ? input.unitId : null,
				},
			],
			tx,
		);
		return posted.movement.id;
	}

	private async movementCode(
		tx: TTx,
		_organizationId: string | null,
	): Promise<string> {
		return this.numbering.next('stock_movement', tx);
	}
}

/** The cost state of a locked balance. */
function costState(locked: { quantityOnHand: string; averageCost: number; totalValue: number }): TCostState {
	return { quantity: locked.quantityOnHand, averageCost: locked.averageCost, totalValue: locked.totalValue };
}

/** Key for grouping ledger totals and balance rows. */
function keyOf(
	productId: string,
	warehouseId: string,
	binId: string | null,
): string {
	return `${productId}::${warehouseId}::${binId ?? ''}`;
}

/** Negates a positive decimal string without touching precision. */
function negate(quantity: string): string {
	return quantity.startsWith('-') ? quantity.slice(1) : `-${quantity}`;
}

/** Formats a number back to the column's `numeric(18,3)` scale. */
function normalizeQuantity(quantity: number): string {
	return quantity.toFixed(3);
}

/**
 * Mints a movement code via the ERP-0009 numbering service.
 *
 * @remarks
 * Format `MV-<YYYYMMDDHHMMSS>-<#6>` — the serial part is sequence-allocated
 * per `(organization, doc_type)` inside the caller's transaction, so codes
 * are unique without a retry loop (hardening plan D4). Kept as a service
 * method (not a free function) because allocation needs the numbering
 * service and the transaction handle.
 */

