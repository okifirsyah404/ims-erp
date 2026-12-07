import type { TTx } from '@drizzle/types';

/**
 * Bulk unit writes shared by the two unit tables (ADR-0036, BE-9-1, ERP-0295).
 *
 * @remarks
 * Receipts, deliveries, returns and manual stock moves name units by serial
 * number. The product module (`product.product_units`) and the inventory
 * module (`inventory.component_units`) implement the same guarded writes, so
 * the inventory unit service can serve both kinds behind one contract.
 */

/** A unit as a document records it. */
export type TUnitRef = {
	id: string;
	serialNumber: string;
	/** ERP-0295 (specific identification): the unit's own cost, IDR minor units. */
	unitCost: number | null;
};

/**
 * One guarded status move of units of one model.
 *
 * @remarks
 * Only units in one of `from` (and, when `fromWarehouseId` is set, stored in
 * that warehouse) move; the caller compares the returned serials with the
 * requested ones and fails its transaction when any is missing.
 */
export type TUnitMove = {
	from: readonly string[];
	fromWarehouseId?: string | null;
	/** ERP-0295: when set, only units sold to this customer move (customer return). */
	fromCustomerId?: string | null;
	to: string;
	storageWarehouseId: string | null;
	binId: string | null;
	/** `undefined` keeps the customer; `null` clears it. */
	customerId?: string | null;
	movementId: string | null;
	/** B-30: set when given, kept otherwise. */
	warrantyExpiresOn?: string | null;
};

/** A unit created `in_stock` by a receipt. */
export type TNewUnit = {
	serialNumber: string;
	storageWarehouseId: string;
	binId: string | null;
	acquiredOn: string;
	supplierWarrantyExpiresOn: string | null;
	unitCost: number | null;
	purchaseOrderLineId: string | null;
	movementId: string | null;
};

/** The bulk unit writes one unit table offers. */
export interface IUnitLedgerPort {
	/** Serials of live units of a model stored in a warehouse in one of `statuses`. */
	serialsIn(modelId: string, warehouseId: string, statuses: readonly string[]): Promise<string[]>;
	/**
	 * Live units of a model with these serials, with their cost (specific
	 * identification); only those in one of `statuses` when it is given.
	 */
	unitsBySerials(modelId: string, serials: readonly string[], statuses?: readonly string[]): Promise<TUnitRef[]>;
	/** Serial numbers among `serials` already used by a live unit of this table. */
	serialsTaken(serials: readonly string[]): Promise<string[]>;
	/** Creates units `in_stock`; joins the caller's transaction. */
	createUnits(modelId: string, units: readonly TNewUnit[], tx?: TTx): Promise<TUnitRef[]>;
	/** Moves the units with these serials; returns the moved ones. */
	moveBySerials(modelId: string, serials: readonly string[], move: TUnitMove, tx?: TTx): Promise<TUnitRef[]>;
}

/** ERP-0295: the opening receipt of a unit created by Add unit, create with a first unit or a catalog import. */
export type TUnitOpening = {
	itemType: 'product' | 'component';
	itemId: string;
	unitId: string;
	warehouseId: string;
	binId: string | null;
	unitCost: number | null;
	createdBy: string | null;
};

/**
 * Posts {@link TUnitOpening} as a `receipt` movement (reference
 * `unit_opening`) with its `movement_units` row, inside the caller's
 * transaction; returns the movement id. Implemented by inventory.
 */
export interface IUnitOpeningPort {
	postUnitOpening(input: TUnitOpening, tx?: TTx): Promise<string>;
}

/** Filter of {@link TUnitBalance} rows. */
export type TUnitBalanceFilter = { warehouseId?: string; binId?: string; modelIds?: string[] };

/**
 * ERP-0295: the stock of one model in one warehouse and storage, counted from
 * its units (`in_stock` + `damaged` on hand, `damaged` never available),
 * valued at the units' own cost.
 */
export type TUnitBalance = {
	modelId: string;
	warehouseId: string;
	binId: string | null;
	onHand: number;
	damaged: number;
	totalValue: number;
	createdAt: Date;
	updatedAt: Date;
};
