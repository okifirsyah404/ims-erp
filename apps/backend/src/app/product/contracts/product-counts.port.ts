/**
 * Port through which the product module reads the inventory catalogs.
 *
 * @remarks
 * ADR-0036 split the catalog: products are `product.product_models`, while
 * components and materials are `inventory.component_models` /
 * `inventory.materials`. Other modules still ask `ExportedProductService` about
 * any catalog item by id (document lines name it by `item_type` + `item_id`,
 * ERP-0320/0296), and the composition of a product names components and materials, so
 * the product facade needs inventory catalog reads.
 *
 * `ExportedInventoryService` reads product kinds back through the product
 * facade, so a constructor edge would close a cycle (ADR-0026). The token is
 * registered with a throwing placeholder by `registerProduct` and overwritten
 * by `registerInventory` with a factory resolving the inventory facade, which
 * is only resolved on first use.
 */

import type { TTx } from '@drizzle/types';

/** A component or material as the product module reads it. */
export type TInventoryCatalogItem = {
	id: string;
	itemType: 'component' | 'material';
	organizationId: string | null;
	code: string;
	sku: string;
	name: string;
	unitLabel: string;
	sellingPrice: number;
	purchasePrice: number;
	specification: string | null;
	imageObjectKey: string | null;
	isActive: boolean;
	warrantyMonths: number | null;
	categoryId: string | null;
	categoryName: string | null;
	brand: string | null;
	/** Component: units `in_stock`; material: quantity on hand over every warehouse (decimal string). */
	onHand: string;
	/** Soft-deleted (archived) catalog row. */
	archived: boolean;
};

/** A component unit as the product module reads it (BE-10-1). */
export type TPortComponentUnit = {
	id: string;
	componentModelId: string;
	serialNumber: string;
	status: string;
	storageWarehouseId: string | null;
	warrantyExpiresOn: string | null;
};

/** Where a removed component unit goes (BE-10-1): back in stock, or damaged (kept in a warehouse or not). */
export type TComponentUnitRelease = {
	status: 'in_stock' | 'damaged';
	storageWarehouseId: string | null;
	binId: string | null;
};

/** What the product module needs from the inventory module. */
export type TProductInventoryPort = {
	/** Component and material rows by id, archived included; unknown ids are absent. */
	catalogItemsByIds(ids: string[]): Promise<TInventoryCatalogItem[]>;
	/** The live component or material with this SKU in the scope (exact scope match). */
	catalogItemBySku(organizationId: string | null, sku: string): Promise<TInventoryCatalogItem | null>;
	/** Ids of live components and materials whose SKU or name matches. */
	searchCatalogIds(search: string): Promise<string[]>;
	/** BE-10-1: live component units by id; unknown ids are absent. */
	componentUnitsByIds(ids: string[]): Promise<TPortComponentUnit[]>;
	/** BE-10-1: ids of live component units whose serial number or model name matches. */
	searchComponentUnitIds(search: string): Promise<string[]>;
	/**
	 * BE-10-1: moves an `in_stock` component unit to `installed` (out of the
	 * warehouse), joining the caller's transaction.
	 *
	 * @returns `false` when the unit is not live and `in_stock` any more (nothing written)
	 */
	installComponentUnit(unitId: string, tx?: TTx): Promise<boolean>;
	/**
	 * BE-10-1: moves an `installed` component unit back to `in_stock` or to
	 * `damaged`, joining the caller's transaction.
	 *
	 * @returns `false` when the unit is not live and `installed` any more (nothing written)
	 */
	releaseComponentUnit(unitId: string, release: TComponentUnitRelease, tx?: TTx): Promise<boolean>;
};

const unwired = (): Promise<never> =>
	Promise.reject(new Error('TProductInventoryPort is wired by registerInventory (ADR-0026, ADR-0036)'));

/** Placeholder registered by `registerProduct`; `registerInventory` replaces it. */
export const UNWIRED_PRODUCT_INVENTORY_PORT: TProductInventoryPort = {
	catalogItemsByIds: unwired,
	catalogItemBySku: unwired,
	searchCatalogIds: unwired,
	componentUnitsByIds: unwired,
	searchComponentUnitIds: unwired,
	installComponentUnit: unwired,
	releaseComponentUnit: unwired,
};
