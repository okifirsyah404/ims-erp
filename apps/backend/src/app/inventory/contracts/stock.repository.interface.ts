import type { TPaginationResult } from '@ims-erp/common';
import type { TStockSelect } from '@drizzle/schemas/inventory.schema';
import type { TTx } from '@drizzle/types';

/**
 * Pagination + filters for the balance list.
 *
 * @remarks
 * `scopeOrganizationId` follows the **warehouse** scope, not the caller's org:
 * a global warehouse's balance row carries `organization_id = NULL`, and every
 * organization sees that same row. `undefined` means "every scope" and is only
 * legitimate for an application admin.
 */
export type TStockPaginationRequest = {
	page: number;
	limit: number;
	/** `undefined` = all scopes (admin only), `null` = shared/global rows. */
	scopeOrganizationId?: string | null;
	/**
	 * With a tenant scope, also list the shared (global-warehouse) rows: a
	 * global warehouse is one shared physical space, readable by everyone
	 * (B-13 UAT: its balances never showed on the Stock list).
	 */
	includeShared?: boolean;
	warehouseId?: string;
	productId?: string;
	binId?: string;
	/** Only balances with `quantity_on_hand > 0`. */
	inStockOnly?: boolean;
	/** Whitelisted sort column; defaults to `createdAt`. */
	sort?: 'quantityOnHand' | 'quantityReserved' | 'quantityAvailable' | 'quantityDamaged' | 'averageCost' | 'totalValue' | 'lastMovementAt' | 'createdAt' | 'updatedAt';
	/** Sort direction; defaults to `desc`. */
	order?: 'asc' | 'desc';
};

/** The key that identifies one balance row. */
export type TStockKey = {
	/** `null` for a global (shared) warehouse. */
	scopeOrganizationId: string | null;
	productId: string;
	/** ADR-0036: set when the balance counts a material (a new row stores it in `material_id`). */
	materialId?: string | null;
	warehouseId: string;
	/** `null` when the stock is not assigned to a bin. */
	binId: string | null;
};

/** The signed delta applied to a balance. */
export type TStockDelta = {
	/** Signed decimal string, e.g. `'10.000'` or `'-3.000'`. */
	quantity: string;
	/** When the movement that caused this delta occurred. */
	occurredAt: Date;
	/**
	 * B-13: signed part of `quantity` that is damaged stock (default `'0'`).
	 * Damaged units count in on hand but never in available; the guard refuses
	 * a delta that would take sellable or damaged stock below zero.
	 */
	damagedQuantity?: string;
};

/**
 * Balance persistence contract.
 *
 * @remarks
 * `applyDelta` is the ONLY way quantity changes, and it is **serialized per
 * balance row**: upsert-if-absent → `SELECT … FOR UPDATE` → conditional
 * `UPDATE … WHERE quantity_on_hand + delta >= 0`. Two concurrent posts against
 * the same `(scope, warehouse, item, bin)` cannot lose an update, and the
 * database itself refuses a delta that would drive the balance negative —
 * the service throws {@link InsufficientStockError} in that case. The CHECK
 * constraints on `stocks` are the last line of defense.
 *
 * `quantity_available` is maintained in the same statement (it is a CHECK
 * constraint: `available = on_hand - reserved`), and stays equal to
 * `quantity_on_hand` until reservations are built.
 */
export interface IStockRepository {
	/** Fetches one filtered page of balances. */
	paginate(
		request: TStockPaginationRequest,
	): Promise<TPaginationResult<TStockSelect>>;

	/** Fetches the balance for an exact key, if it exists. */
	findByKey(key: TStockKey): Promise<TStockSelect | null>;

	/** Lists every balance in one scope. Used by the recompute repair path. */
	listByScope(
		scopeOrganizationId: string | null,
	): Promise<TStockSelect[]>;

	/**
	 * Atomically adds a signed delta to a balance, creating it if absent.
	 *
	 * @param key - Which balance to touch
	 * @param delta - Signed quantity and the movement time
	 * @returns The row after the update
	 */
	applyDelta(
		key: TStockKey,
		delta: TStockDelta,
		tx?: TTx,
	): Promise<TStockSelect>;

	/**
	 * Sets a balance to an absolute quantity, creating it if absent.
	 *
	 * @remarks
	 * Only for `recomputeFromLedger`: the recompute derives the truth from the
	 * ledger, so it overwrites rather than accumulating — that is what makes it
	 * idempotent.
	 */
	setQuantity(
		key: TStockKey,
		quantity: string,
		lastMovementAt: Date | null,
		tx?: TTx,
		/** B-13: the damaged part of `quantity` (default `'0'`). */
		damagedQuantity?: string,
	): Promise<TStockSelect>;

	/**
	 * Ensures the balance row exists and locks it (`FOR UPDATE`) for a cost
	 * update inside `tx`; returns the quantity and cost before the movement.
	 */
	lockForCost(
		key: TStockKey,
		tx: TTx,
	): Promise<{ quantityOnHand: string; averageCost: number; totalValue: number; quantityDamaged?: string }>;

	/** Sets the moving-average cost and value of a balance (ADR-0011 §5). */
	setCost(key: TStockKey, cost: { averageCost: number; totalValue: number }, tx?: TTx): Promise<void>;

	/** Hard-deletes a balance row (recompute cleanup for empty keys). */
	remove(key: TStockKey): Promise<boolean>;

	/** Available quantity per item over every warehouse (website catalog, M04). */
	availableByProducts(productIds: string[]): Promise<{ productId: string; available: number }[]>;

	/**
	 * Available quantity summed over every bin, for every product that has a
	 * stock row. A product absent from the result holds 0. Backs the stock range
	 * filter of the product list (ADR-0026: the product module cannot read `stocks`).
	 */
	availableTotals(): Promise<{ productId: string; available: number }[]>;
	/**
	 * Products with a physical presence in one warehouse (ADR-0026).
	 *
	 * @remarks
	 * A live serialized unit or a stock balance. `product` filters its list by
	 * warehouse with these ids instead of querying `inventory.*` itself.
	 */
	productIdsInWarehouse(warehouseId: string): Promise<string[]>;

	/**
	 * Products with a positive on-hand balance per warehouse.
	 *
	 * @remarks
	 * Materials are never serialized, so their "is it here" answer is a
	 * balance. The caller counts distinct products per warehouse.
	 */
	countMaterialStocks(
		warehouseIds: string[],
	): Promise<Array<{ warehouseId: string | null; productId: string }>>;
}
