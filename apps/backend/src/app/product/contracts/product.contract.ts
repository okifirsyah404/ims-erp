import { z } from 'zod';
import { ITEM_UNITS, PRODUCT_KINDS } from '@drizzle/schemas/product.schema';

/**
 * Request/response schemas for the item and unit endpoints.
 *
 * @remarks
 * Parsed at the controller boundary; the service refines. Pagination follows
 * `api-conventions.md`: 1-based `page`, `limit` capped at 100.
 */

/** Pagination shared by every list endpoint in this module. */
export const inventoryPaginationSchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, starting at 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page (1-100)'),
});

/** List filter for products. */
export const productListQuerySchema = inventoryPaginationSchema.extend({
	search: z.string().min(1).optional().describe('Case-insensitive partial match on SKU or name'),
	productKind: z.enum(PRODUCT_KINDS).optional().describe('Only this kind: `product`, `component` or `material`'),
	productCategoryId: z.uuid().optional().describe('Only products of this category'),
	/** `true` = only products offered for new documents (pickers). */
	activeOnly: z
		.union([z.boolean(), z.enum(['true', 'false'])])
		.transform((value) => value === true || value === 'true')
		.optional()
		.describe('`true`: only products offered for new documents (pickers); the older shorthand of `status=active`'),
	/** Lifecycle filter; `activeOnly` is the older shorthand for `active`. */
	status: z.enum(['all', 'active', 'inactive']).optional().describe('Lifecycle filter on `isActive`; wins over `activeOnly` when both are sent'),
	/** Selling price range, integer IDR minor units, both ends inclusive. */
	minPrice: z.coerce.number().int().min(0).optional().describe('Lowest selling price, IDR minor units, inclusive'),
	maxPrice: z.coerce.number().int().min(0).optional().describe('Highest selling price, IDR minor units, inclusive'),
	/**
	 * On-hand range: the available quantity summed over every warehouse bin.
	 * A product with no stock row counts as 0.
	 */
	minStock: z.coerce.number().min(0).optional().describe('Lowest available quantity summed over every warehouse bin, inclusive; no stock row counts as 0'),
	maxStock: z.coerce.number().min(0).optional().describe('Highest available quantity summed over every warehouse bin, inclusive'),
	sortBy: z.enum(['name', 'code', 'price']).optional().describe('Sort column (default `name`)'),
	sortDir: z.enum(['asc', 'desc']).optional().describe('Sort direction'),
	/**
	 * Scope the list to products with at least one live unit in this warehouse.
	 * Used by the warehouse detail page's kind tabs.
	 */
	warehouseId: z.uuid().optional().describe('Only products physically present in this warehouse (a live serial unit or a stock balance); each row then carries `quantityOnHand` of that warehouse'),
	includeArchived: z
		.union([z.boolean(), z.enum(['true', 'false'])])
		.transform((value) => value === true || value === 'true')
		.optional()
		.describe('`true` also lists archived (soft-deleted) products'),
});

/** Query for the slider bounds of the list filters. */
export const productRangesQuerySchema = z.object({
	productKind: z.enum(PRODUCT_KINDS).optional().describe('Bounds over this kind only; every kind when omitted'),
});

/**
 * Body for creating an item.
 *
 * @remarks
 * `code` is deliberately absent: ERP-0043 allocates it from the numbering
 * authority (`PRD-`/`MAT-`/`CMP-` per kind), and `.strict()` rejects a client
 * that tries to send one. `sku` stays user-typed and required.
 */
export const createProductSchema = z
	.object({
		organizationId: z.string().min(1).nullable().optional().describe('Owning organization. Only an application admin may choose it (or `null` for a global item); everyone else is pinned to the organization of the request'),
		sku: z.string().min(1).max(64).describe('Manufacturer/business SKU, unique per organization; immutable'),
		serialNumber: z.string().trim().max(200).nullable().optional().describe('Serial number typed by the user'),
		name: z.string().min(1).describe('Product name'),
		description: z.string().nullable().optional().describe('Free-text description'),
		productKind: z.enum(PRODUCT_KINDS).describe('`product`, `component` or `material`; decides the code series (`PRD-`/`CMP-`/`MAT-`); immutable'),
		productCategoryId: z.uuid().nullable().optional().describe('Category; it must exist, be live and active'),
		brand: z.string().trim().max(100).nullable().optional().describe('Brand'),
		specification: z.string().max(4000).nullable().optional().describe('Technical specification'),
		unitLabel: z.enum(ITEM_UNITS).default('pcs').describe('Unit of measure'),
		isActive: z.boolean().default(true).describe('Offered for new documents'),
		isSerialized: z.boolean().default(false).describe('Tracked per serial unit; requires `isStockTracked`'),
		isStockTracked: z.boolean().default(true).describe('Stock balances are kept for this product'),
		/** Stored as `numeric(18,3)`, so the insert value is a decimal string. */
		minStockQty: z.coerce
			.number()
			.min(0)
			.default(0)
			.transform((value) => value.toFixed(3))
			.describe('Minimum stock level that raises a low-stock alert (up to 3 decimals)'),
		/** B-30: standard customer warranty in months for a sale without a project; null = none. */
		warrantyMonths: z.coerce.number().int().min(0).max(120).nullable().optional().describe('Standard customer warranty in months for a sale without a project (0-120); `null` = none'),
		barcode: z.string().nullable().optional().describe('Barcode'),
		sellingPrice: z.coerce.number().int().min(0).default(0).describe('Selling price, IDR minor units (rupiah × 100)'),
		purchasePrice: z.coerce.number().int().min(0).default(0).describe('Purchase price, IDR minor units (rupiah × 100)'),
		currencyCode: z.string().length(3).default('IDR').describe('Always `IDR`'),
	})
	.strict();

/** Body for updating an item. `code`, `sku` and `productKind` are immutable. */
export const updateProductSchema = z
	.object({
		name: z.string().min(1).optional().describe('Product name'),
		description: z.string().nullable().optional().describe('Free-text description'),
		serialNumber: z.string().trim().max(200).nullable().optional().describe('Serial number typed by the user'),
		productCategoryId: z.uuid().nullable().optional().describe('Category; a newly chosen one must exist, be live and active'),
		brand: z.string().trim().max(100).nullable().optional().describe('Brand'),
		specification: z.string().max(4000).nullable().optional().describe('Technical specification'),
		unitLabel: z.enum(ITEM_UNITS).optional().describe('Unit of measure'),
		isActive: z.boolean().optional().describe('Offered for new documents'),
		isSerialized: z.boolean().optional().describe('Tracked per serial unit; cannot change while the product still has units'),
		isStockTracked: z.boolean().optional().describe('Stock balances are kept for this product'),
		minStockQty: z.coerce
			.number()
			.min(0)
			.optional()
			.transform((value) => value?.toFixed(3))
			.describe('Minimum stock level that raises a low-stock alert (up to 3 decimals)'),
		warrantyMonths: z.coerce.number().int().min(0).max(120).nullable().optional().describe('Standard customer warranty in months (0-120); `null` = none'),
		barcode: z.string().nullable().optional().describe('Barcode'),
		sellingPrice: z.coerce.number().int().min(0).optional().describe('Selling price, IDR minor units (rupiah × 100)'),
		purchasePrice: z.coerce.number().int().min(0).optional().describe('Purchase price, IDR minor units (rupiah × 100)'),
		currencyCode: z.string().length(3).optional().describe('Always `IDR`'),
	})
	.strict();

/** Path params carrying a single resource id. */
/** `PUT /products/:id/components` body: the whole composition, in order. */
export const productComponentsSchema = z.object({
	lines: z
		.array(
			z.object({
				componentId: z.uuid().describe('A live component or material'),
				/** `numeric(18,3)`: positive, at most three decimals. */
				quantity: z.coerce
					.number()
					.positive()
					.refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6)
					.describe('Needed per one unit of the product, in the component unit; positive, at most 3 decimals'),
			}),
		)
		.max(50)
		.refine((lines) => new Set(lines.map((line) => line.componentId)).size === lines.length)
		.describe('The whole composition in display order (at most 50, no component twice); an empty list clears it'),
});

export { idParamSchema } from './../../inventory/contracts/pagination.contract';
