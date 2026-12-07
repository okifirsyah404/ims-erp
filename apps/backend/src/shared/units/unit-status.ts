import type { ProductUnitStatus } from '@drizzle/schemas/product.schema';
import type { ComponentUnitStatus } from '@drizzle/schemas/inventory.schema';

/**
 * Status rules of the two unit tables (ADR-0036, BE-9-1).
 *
 * @remarks
 * Pure functions shared by the product module (`product.product_units`) and the
 * inventory module (`inventory.component_units`). They replace the single
 * `SERIAL_STATUS_TRANSITIONS` map of `inventory.item_serials` for the new unit
 * tables: `pre_order` is gone (a purchase order no longer creates provisional
 * units), `lost -> in_stock` is a found unit (reached only through an
 * adjustment increase), and component units add `installed`.
 */

/** Where a product unit may go from each status. */
export const PRODUCT_UNIT_TRANSITIONS: Record<ProductUnitStatus, readonly ProductUnitStatus[]> = {
	in_stock: ['sold', 'issued', 'lost', 'damaged', 'returned', 'applied_warranty'],
	sold: ['in_stock', 'damaged'],
	issued: ['in_stock', 'lost'],
	lost: ['in_stock'],
	damaged: ['in_stock', 'returned', 'lost'],
	returned: [],
	applied_warranty: ['in_stock', 'lost'],
};

/** Where a component unit may go: the product map plus `installed` (BE-10-1). */
export const COMPONENT_UNIT_TRANSITIONS: Record<ComponentUnitStatus, readonly ComponentUnitStatus[]> = {
	...PRODUCT_UNIT_TRANSITIONS,
	in_stock: [...PRODUCT_UNIT_TRANSITIONS.in_stock, 'installed'],
	installed: ['in_stock', 'damaged', 'lost'],
};

/** Statuses in which a unit is never in a warehouse (storage and bin cleared). */
export const OUT_OF_WAREHOUSE_STATUSES: readonly ComponentUnitStatus[] = [
	'sold',
	'issued',
	'lost',
	'returned',
	'applied_warranty',
	'installed',
];

/** The storage fields a status write must carry. */
export type TUnitStorage = { storageWarehouseId: string | null; binId: string | null };

/** Why a unit write breaks the status rules. */
export type TUnitRuleViolation = 'transition' | 'warehouseRequired' | 'warehouseNotAllowed' | 'binWithoutWarehouse';

/**
 * Checks one status write of a unit: the edge and the storage rule.
 *
 * @remarks
 * The storage rule (owner decision 2026-12-06): `in_stock` needs a storage
 * warehouse, the out-of-warehouse statuses clear it and the bin, `damaged`
 * keeps it or not, and a bin needs a warehouse. The database checks are the
 * backstop; this answers first so the caller can raise a domain error.
 *
 * @param transitions - {@link PRODUCT_UNIT_TRANSITIONS} or {@link COMPONENT_UNIT_TRANSITIONS}
 * @param from - Current status, or `null` for a new unit
 * @param to - Requested status
 * @param storage - The storage fields after the write
 * @returns The first violation, or `null` when the write is allowed
 */
export function unitWriteViolation<S extends string>(
	transitions: Record<S, readonly S[]>,
	from: S | null,
	to: S,
	storage: TUnitStorage,
): TUnitRuleViolation | null {
	if (from !== null && from !== to && !transitions[from].includes(to)) return 'transition';
	if (from === null && to !== 'in_stock') return 'transition';
	if (to === 'in_stock' && !storage.storageWarehouseId) return 'warehouseRequired';
	if ((OUT_OF_WAREHOUSE_STATUSES as readonly string[]).includes(to) && storage.storageWarehouseId) return 'warehouseNotAllowed';
	if (!storage.storageWarehouseId && storage.binId) return 'binWithoutWarehouse';
	return null;
}
