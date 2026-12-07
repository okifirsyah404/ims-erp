/**
 * Unit ledger of receipts, deliveries, returns and manual stock moves
 * (ADR-0036, BE-9-1, ERP-0320).
 *
 * @remarks
 * Documents name a catalog item and, for a product or component, one serial
 * number per unit. This service turns those serials into writes on the unit
 * table of the item's catalog:
 *
 * - product units (`product.product_units`) through the product facade
 *   (`ExportedProductService.productUnitLedger`), so the product module stays
 *   their only writer;
 * - component units (`inventory.component_units`) through the inventory
 *   repository.
 *
 * Every write is a guarded bulk update inside the caller's transaction: the
 * result names the units that moved and the serials that did not, and the
 * caller fails its transaction when any serial is missing. The units a
 * movement moved are recorded on `inventory.movement_units`. A material has
 * no units.
 */
import { inject, injectable } from 'tsyringe';
import type { TTx } from '@drizzle/types';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '@app/product/constants/di';
import type { ExportedProductService } from '@app/product/services/exported-product.service';
import {
	COMPONENT_UNIT_TRANSITIONS,
	PRODUCT_UNIT_TRANSITIONS,
	unitWriteViolation,
} from '@shared/units/unit-status';
import type { IUnitLedgerPort, TNewUnit, TUnitMove, TUnitRef } from '@shared/units/unit-move';
import { COMPONENT_UNIT_REPOSITORY_TOKEN, MOVEMENT_REPOSITORY_TOKEN } from '../constants/di';
import type { IComponentUnitRepository } from '../contracts/catalog.repository.interface';
import type { IMovementRepository } from '../contracts/movement.repository.interface';
import { InventoryRuleViolationError, SerialNumberTakenError } from '../errors/inventory.errors';

/** The unit table of a catalog item. */
export type TUnitKind = 'product' | 'component';

/** The units a document line moved, by table (exactly one id set per unit). */
export type TLineUnit = {
	productUnitId: string | null;
	componentUnitId: string | null;
	serialNumber: string;
	/** The unit's own cost (specific identification, owner decision 2026-12-07). */
	unitCost: number | null;
};


/** What a guarded move did. */
export type TUnitMoveResult = {
	/** Requested serials that were not in the required status/warehouse (nothing moved for them). */
	missing: string[];
	/** The units that moved. */
	units: TLineUnit[];
};

@injectable()
export class SerialUnitService {
	constructor(
		@inject(COMPONENT_UNIT_REPOSITORY_TOKEN)
		private readonly componentUnits: Pick<IComponentUnitRepository, 'serialsIn' | 'serialsTaken' | 'unitsBySerials' | 'createUnits' | 'moveBySerials'>,
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly products: Pick<ExportedProductService, 'assertProduct' | 'productUnitLedger'>,
		@inject(MOVEMENT_REPOSITORY_TOKEN)
		private readonly movements: Pick<IMovementRepository, 'recordUnits'>,
	) {}

	/**
	 * The unit table of a catalog item.
	 *
	 * @throws {ProductNotFoundError} When the item is absent or archived
	 * @throws {InventoryRuleViolationError} When the item is a material (no units)
	 */
	private async kindOf(itemId: string, expected?: TUnitKind): Promise<{ kind: TUnitKind; ledger: IUnitLedgerPort }> {
		const item = await this.products.assertProduct(itemId);
		if (expected && item.productKind !== expected) throw new InventoryRuleViolationError(`"${item.sku}" is not a ${expected}`);
		if (item.productKind === 'product') return { kind: 'product', ledger: this.products.productUnitLedger() };
		if (item.productKind === 'component') return { kind: 'component', ledger: this.componentUnits };
		throw new InventoryRuleViolationError(`"${item.sku}" is a material and has no units`);
	}

	private static check(kind: TUnitKind, from: string, move: Pick<TUnitMove, 'to' | 'storageWarehouseId' | 'binId'>): void {
		const transitions = (kind === 'product' ? PRODUCT_UNIT_TRANSITIONS : COMPONENT_UNIT_TRANSITIONS) as Record<string, readonly string[]>;
		const violation = unitWriteViolation(transitions, from, move.to, move);
		if (violation) throw new InventoryRuleViolationError(`A ${kind} unit cannot move from "${from}" to "${move.to}" (${violation})`);
	}

	private static lineUnits(kind: TUnitKind, refs: TUnitRef[]): TLineUnit[] {
		return refs.map((ref) => ({
			productUnitId: kind === 'product' ? ref.id : null,
			componentUnitId: kind === 'component' ? ref.id : null,
			serialNumber: ref.serialNumber,
			unitCost: ref.unitCost ?? null,
		}));
	}

	/** Total cost of moved units (a unit without a cost counts 0). */
	static totalCost(units: readonly TLineUnit[]): number {
		return units.reduce((sum, unit) => sum + (unit.unitCost ?? 0), 0);
	}

	/** Average unit cost, rounded to the sen. */
	static averageCost(units: readonly TLineUnit[]): number {
		return units.length === 0 ? 0 : Math.round(SerialUnitService.totalCost(units) / units.length);
	}

	private async record(movementId: string | null, units: TLineUnit[], tx?: TTx): Promise<void> {
		if (!movementId || units.length === 0) return;
		await this.movements.recordUnits(
			movementId,
			units.map(({ productUnitId, componentUnitId }) => ({ productUnitId, componentUnitId })),
			tx,
		);
	}

	private async move(itemId: string, serials: readonly string[], move: TUnitMove, tx: TTx): Promise<TUnitMoveResult> {
		const { kind, ledger } = await this.kindOf(itemId);
		for (const from of move.from) SerialUnitService.check(kind, from, move);
		const units = SerialUnitService.lineUnits(kind, await ledger.moveBySerials(itemId, serials, move, tx));
		await this.record(move.movementId, units, tx);
		const moved = new Set(units.map((unit) => unit.serialNumber));
		return { missing: serials.filter((serial) => !moved.has(serial)), units };
	}

	/**
	 * Average cost of the units with these serials (specific identification,
	 * owner decision 2026-12-07): an outbound unit movement is posted at it
	 * before the guarded move takes the very same units.
	 */
	async averageCostOf(itemId: string, serials: readonly string[]): Promise<number> {
		const { kind, ledger } = await this.kindOf(itemId);
		return SerialUnitService.averageCost(SerialUnitService.lineUnits(kind, await ledger.unitsBySerials(itemId, serials)));
	}

	/**
	 * ERP-0320: the units with these serials (ids and own cost), for an
	 * adjustment that names units before it posts.
	 */
	async unitsOf(itemId: string, serials: readonly string[]): Promise<TLineUnit[]> {
		if (serials.length === 0) return [];
		const { kind, ledger } = await this.kindOf(itemId);
		return SerialUnitService.lineUnits(kind, await ledger.unitsBySerials(itemId, serials));
	}

	/**
	 * ERP-0320: serials among `serials` held by a `lost` unit of this item, which
	 * an adjustment increase brings back (`lost -> in_stock`) instead of
	 * creating a new unit.
	 */
	async lostSerials(itemId: string, serials: readonly string[]): Promise<string[]> {
		if (serials.length === 0) return [];
		const { ledger } = await this.kindOf(itemId);
		return (await ledger.unitsBySerials(itemId, serials, ['lost'])).map((unit) => unit.serialNumber);
	}

	/**
	 * ERP-0320 adjustment increase: `lost` units of the item with these serials
	 * are found and come back `in_stock` in the warehouse at their own cost.
	 */
	findLostUnits(
		itemId: string,
		serials: readonly string[],
		data: { warehouseId: string; binId: string | null; movementId: string | null },
		tx: TTx,
	): Promise<TUnitMoveResult> {
		return this.move(
			itemId,
			serials,
			{ from: ['lost'], to: 'in_stock', storageWarehouseId: data.warehouseId, binId: data.binId, movementId: data.movementId },
			tx,
		);
	}

	/** ERP-0320: serials among `serials` already used by a live unit of the item's unit table. */
	async serialsTaken(itemId: string, serials: readonly string[]): Promise<string[]> {
		if (serials.length === 0) return [];
		const { ledger } = await this.kindOf(itemId);
		return ledger.serialsTaken(serials);
	}

	/**
	 * ERP-0320 adjustment decrease (owner decision 2026-12-07): `in_stock`
	 * units of the warehouse become `lost` (storage cleared) or `damaged`
	 * (kept in the warehouse, never available).
	 */
	adjustOutUnits(
		itemId: string,
		serials: readonly string[],
		data: { warehouseId: string; outcome: 'lost' | 'damaged'; binId: string | null; movementId: string | null },
		tx: TTx,
	): Promise<TUnitMoveResult> {
		const lost = data.outcome === 'lost';
		return this.move(
			itemId,
			serials,
			{
				from: ['in_stock'],
				fromWarehouseId: data.warehouseId,
				to: data.outcome,
				storageWarehouseId: lost ? null : data.warehouseId,
				binId: lost ? null : data.binId,
				movementId: data.movementId,
			},
			tx,
		);
	}

	/** Serials of an item in stock in one warehouse, for picking a delivery or an issue. */
	async inStockSerials(itemId: string, warehouseId: string, expected?: TUnitKind): Promise<string[]> {
		const { ledger } = await this.kindOf(itemId, expected);
		return ledger.serialsIn(itemId, warehouseId, ['in_stock']);
	}

	/** Serials a purchase return may send back: `in_stock` or `damaged` in one warehouse. */
	async supplierReturnableSerials(itemId: string, warehouseId: string): Promise<string[]> {
		const { ledger } = await this.kindOf(itemId);
		return ledger.serialsIn(itemId, warehouseId, ['in_stock', 'damaged']);
	}

	/**
	 * Creates the units of a goods receipt line (BE-9-1 "goods receipt creates
	 * units"), `in_stock` in the receipt warehouse, inside the caller's
	 * transaction.
	 *
	 * @throws {SerialNumberTakenError} When a serial is repeated or already used in the item's unit table
	 */
	async receiveUnits(itemId: string, units: readonly TNewUnit[], tx: TTx): Promise<TLineUnit[]> {
		const { kind, ledger } = await this.kindOf(itemId);
		const serials = units.map((unit) => unit.serialNumber);
		if (new Set(serials).size !== serials.length) throw new SerialNumberTakenError();
		if ((await ledger.serialsTaken(serials)).length > 0) throw new SerialNumberTakenError();
		for (const unit of units) {
			const violation = unitWriteViolation(PRODUCT_UNIT_TRANSITIONS, null, 'in_stock', unit);
			if (violation) throw new InventoryRuleViolationError(`A new ${kind} unit breaks the storage rule (${violation})`);
		}
		const created = SerialUnitService.lineUnits(kind, await ledger.createUnits(itemId, units, tx));
		await this.record(units[0]?.movementId ?? null, created, tx);
		return created;
	}

	/** Delivery (`in_stock` → `sold`, customer set, storage cleared). */
	sellUnits(
		itemId: string,
		serials: readonly string[],
		data: { warehouseId: string; customerId: string | null; movementId: string | null; warrantyExpiresOn?: string | null },
		tx: TTx,
	): Promise<TUnitMoveResult> {
		return this.move(
			itemId,
			serials,
			{
				from: ['in_stock'],
				fromWarehouseId: data.warehouseId,
				to: 'sold',
				storageWarehouseId: null,
				binId: null,
				customerId: data.customerId,
				movementId: data.movementId,
				warrantyExpiresOn: data.warrantyExpiresOn ?? null,
			},
			tx,
		);
	}

	/**
	 * Customer return: the same sold units come back `in_stock` or `damaged`
	 * in the return warehouse. With `customerId`, only units sold to that
	 * customer move (a unit sold to someone else is reported missing).
	 */
	receiveCustomerUnits(
		itemId: string,
		serials: readonly string[],
		data: { warehouseId: string; binId: string | null; status: 'in_stock' | 'damaged'; movementId: string | null; customerId?: string | null },
		tx: TTx,
	): Promise<TUnitMoveResult> {
		return this.move(
			itemId,
			serials,
			{
				from: ['sold'],
				fromCustomerId: data.customerId ?? null,
				to: data.status,
				storageWarehouseId: data.warehouseId,
				binId: data.binId,
				customerId: null,
				movementId: data.movementId,
			},
			tx,
		);
	}

	/** Purchase return (`in_stock` / `damaged` in the warehouse → `returned`, storage cleared). */
	returnUnits(
		itemId: string,
		serials: readonly string[],
		data: { warehouseId: string; movementId: string | null },
		tx: TTx,
	): Promise<TUnitMoveResult> {
		return this.move(
			itemId,
			serials,
			{ from: ['in_stock', 'damaged'], fromWarehouseId: data.warehouseId, to: 'returned', storageWarehouseId: null, binId: null, movementId: data.movementId },
			tx,
		);
	}

	/** Manual issue (`in_stock` in the warehouse → `issued`, storage cleared, B-29). */
	issueUnits(
		itemId: string,
		serials: readonly string[],
		data: { warehouseId: string; movementId: string | null },
		tx: TTx,
	): Promise<TUnitMoveResult> {
		return this.move(
			itemId,
			serials,
			{ from: ['in_stock'], fromWarehouseId: data.warehouseId, to: 'issued', storageWarehouseId: null, binId: null, movementId: data.movementId },
			tx,
		);
	}

	/**
	 * Manual receipt (B-29): an `issued` unit comes back `in_stock`; a serial
	 * not known yet becomes a new unit `in_stock`.
	 *
	 * @throws {SerialNumberTakenError} When a serial is held by a unit in another status
	 */
	async receiveManualUnits(
		itemId: string,
		serials: readonly string[],
		data: { warehouseId: string; binId: string | null; movementId: string | null; acquiredOn: string; unitCost: number | null },
		tx: TTx,
	): Promise<TLineUnit[]> {
		const back = await this.move(
			itemId,
			serials,
			{ from: ['issued'], to: 'in_stock', storageWarehouseId: data.warehouseId, binId: data.binId, movementId: data.movementId },
			tx,
		);
		if (back.missing.length === 0) return back.units;
		const created = await this.receiveUnits(
			itemId,
			back.missing.map((serialNumber) => ({
				serialNumber,
				storageWarehouseId: data.warehouseId,
				binId: data.binId,
				acquiredOn: data.acquiredOn,
				supplierWarrantyExpiresOn: null,
				unitCost: data.unitCost,
				purchaseOrderLineId: null,
				movementId: data.movementId,
			})),
			tx,
		);
		return [...back.units, ...created];
	}
}
