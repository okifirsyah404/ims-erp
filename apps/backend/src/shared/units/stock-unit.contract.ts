import { z } from 'zod';
import { docDate, docId, docMoney } from '@http/openapi-fields';

/**
 * The cross-item unit lists of BE-8-2 (`GET /products/units`,
 * `GET /inventory/component-units`; ERP-0297): one row per unit, across the
 * catalog items of one kind, for the Stock page and the warehouse detail.
 *
 * @remarks
 * Each module validates the status vocabulary of its own table. The per-item
 * lists (`/products/:id/units`, `/inventory/components/:id/units`) stay as
 * they are.
 */

/** Sort columns of a unit list. */
export const STOCK_UNIT_SORTS = ['serialNumber', 'itemName', 'acquiredOn'] as const;

/** Query fields shared by both unit lists; each route adds its model filter. */
export const stockUnitListQueryShape = {
	page: z.coerce.number().int().min(1).default(1).describe('Page number, starting at 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page (1-100)'),
	storageWarehouseId: z.uuid().optional().describe('Only units stored in this warehouse now; outside the caller\'s warehouses the page is empty'),
	status: z.string().min(1).default('in_stock').describe('Only units in this status (default `in_stock`)'),
	categoryId: z.uuid().optional().describe('Only units of models in this category'),
	binId: z.uuid().optional().describe('Only units in this storage (bin)'),
	search: z.string().trim().min(1).max(100).optional().describe('Case-insensitive partial match on serial number, item name or SKU'),
	sortBy: z.enum(STOCK_UNIT_SORTS).default('serialNumber').describe('Sort column'),
	sortDir: z.enum(['asc', 'desc']).default('asc').describe('Sort direction'),
};

/** `GET /products/units` query. */
export const productStockUnitQuerySchema = z.object({
	...stockUnitListQueryShape,
	productModelId: z.uuid().optional().describe('Only units of this product model'),
});

/** `GET /inventory/component-units` query. */
export const componentStockUnitQuerySchema = z.object({
	...stockUnitListQueryShape,
	componentModelId: z.uuid().optional().describe('Only units of this component model'),
});

/** What a repository filters a unit list by (after the controller applied the read scope). */
export type TStockUnitFilter = {
	page: number;
	limit: number;
	/** The caller's warehouses (`undefined` = every warehouse; empty = none). */
	warehouseIds?: string[];
	status: string;
	modelId?: string;
	categoryId?: string;
	binId?: string;
	search?: string;
	sortBy: (typeof STOCK_UNIT_SORTS)[number];
	sortDir: 'asc' | 'desc';
};

/** One unit row as the repository reads it (unit columns plus its model). */
export type TStockUnitRecord = {
	id: string;
	serialNumber: string;
	status: string;
	itemId: string;
	itemName: string;
	itemSku: string;
	imageObjectKey: string | null;
	storageWarehouseId: string | null;
	binId: string | null;
	acquiredOn: string | null;
	supplierWarrantyExpiresOn: string | null;
	unitCost: number | null;
};

/** One unit row as the list returns it. */
export type TStockUnitView = Omit<TStockUnitRecord, 'imageObjectKey'> & {
	imageUrl: string | null;
	storageWarehouseName: string | null;
	binName: string | null;
};

/** Response row of both unit lists. */
export const stockUnitRowSchema = z
	.object({
		id: docId('Unit id'),
		serialNumber: z.string(),
		status: z.string().describe('Unit status of its table'),
		itemId: docId('Catalog model of the unit'),
		itemName: z.string().describe('Model name'),
		itemSku: z.string().describe('Model SKU'),
		imageUrl: z.string().nullable().describe('Signed URL of the model cover; null when it has none'),
		storageWarehouseId: z.string().nullable().describe('Warehouse the unit is stored in now; null = not in a warehouse'),
		storageWarehouseName: z.string().nullable(),
		binId: z.string().nullable(),
		binName: z.string().nullable(),
		acquiredOn: docDate('Procurement date').nullable(),
		supplierWarrantyExpiresOn: docDate('Supplier warranty end').nullable(),
		unitCost: docMoney('Own cost of the unit in IDR minor units; null without `product:read_cost`').nullable(),
	})
	.describe('One unit with its model and storage (BE-8-2)')
	.meta({ id: 'StockUnitRow' });
