import { z } from 'zod';
import { ITEM_UNITS } from '@drizzle/schemas/product.schema';
import { firstUnitFields } from '@shared/units/unit.contract';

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
	 * Units in stock range over every warehouse (ADR-0036: stock of a product
	 * is the count of its units `in_stock`).
	 */
	minStock: z.coerce.number().min(0).optional().describe('Lowest number of units in stock over every warehouse, inclusive'),
	maxStock: z.coerce.number().min(0).optional().describe('Highest number of units in stock over every warehouse, inclusive'),
	sortBy: z.enum(['name', 'code', 'price']).optional().describe('Sort column (default `name`)'),
	sortDir: z.enum(['asc', 'desc']).optional().describe('Sort direction'),
	/**
	 * Scope the list to products with at least one live unit in this warehouse.
	 * Used by the warehouse detail page's kind tabs.
	 */
	warehouseId: z.uuid().optional().describe('Only products with a unit `in_stock` in this warehouse; each row then carries `quantityOnHand`, the units in stock there'),
	includeArchived: z
		.union([z.boolean(), z.enum(['true', 'false'])])
		.transform((value) => value === true || value === 'true')
		.optional()
		.describe('`true` also lists archived (soft-deleted) products'),
});

/**
 * Body for creating an item.
 *
 * @remarks
 * `code` is deliberately absent: ERP-0043 allocates it from the `PRD-`
 * series, and `.strict()` rejects a client that tries to send one. `sku`
 * stays user-typed and required. ADR-0036: a product model has no kind,
 * serialization or stock flags; an optional `serialNumber` creates its first
 * unit `in_stock` in `storageWarehouseId` in the same transaction.
 */
export const createProductSchema = z
	.object({
		organizationId: z.string().min(1).nullable().optional().describe('Owning organization. Only an application admin may choose it (or `null` for a global item); everyone else is pinned to the organization of the request'),
		sku: z.string().min(1).max(64).describe('Manufacturer/business SKU, unique per organization; immutable'),
		...firstUnitFields,
		name: z.string().min(1).describe('Product name'),
		description: z.string().nullable().optional().describe('Free-text description'),
		productCategoryId: z.uuid().nullable().optional().describe('Category; it must exist, be live and active'),
		brand: z.string().trim().max(100).nullable().optional().describe('Brand'),
		specification: z.string().max(4000).nullable().optional().describe('Technical specification'),
		unitLabel: z.enum(ITEM_UNITS).default('pcs').describe('Unit of measure'),
		isActive: z.boolean().default(true).describe('Offered for new documents'),
		/** B-30: standard customer warranty in months for a sale without a project; null = none. */
		warrantyMonths: z.coerce.number().int().min(0).max(120).nullable().optional().describe('Standard customer warranty in months for a sale without a project (0-120); `null` = none'),
		barcode: z.string().nullable().optional().describe('Barcode'),
		sellingPrice: z.coerce.number().int().min(0).default(0).describe('Selling price, IDR minor units (rupiah × 100)'),
		purchasePrice: z.coerce.number().int().min(0).default(0).describe('Purchase price, IDR minor units (rupiah × 100)'),
		currencyCode: z.string().length(3).default('IDR').describe('Always `IDR`'),
	})
	.strict();

/** Body for updating a product model. `code` and `sku` are immutable. */
export const updateProductSchema = z
	.object({
		name: z.string().min(1).optional().describe('Product name'),
		description: z.string().nullable().optional().describe('Free-text description'),
		productCategoryId: z.uuid().nullable().optional().describe('Category; a newly chosen one must exist, be live and active'),
		brand: z.string().trim().max(100).nullable().optional().describe('Brand'),
		specification: z.string().max(4000).nullable().optional().describe('Technical specification'),
		unitLabel: z.enum(ITEM_UNITS).optional().describe('Unit of measure'),
		isActive: z.boolean().optional().describe('Offered for new documents'),
		warrantyMonths: z.coerce.number().int().min(0).max(120).nullable().optional().describe('Standard customer warranty in months (0-120); `null` = none'),
		barcode: z.string().nullable().optional().describe('Barcode'),
		sellingPrice: z.coerce.number().int().min(0).optional().describe('Selling price, IDR minor units (rupiah × 100)'),
		purchasePrice: z.coerce.number().int().min(0).optional().describe('Purchase price, IDR minor units (rupiah × 100)'),
		currencyCode: z.string().length(3).optional().describe('Always `IDR`'),
	})
	.strict();

/** Composition line types (ADR-0036): a product is made of components and materials. */
export const COMPOSITION_ITEM_TYPES = ['component', 'material'] as const;
export type TCompositionItemType = (typeof COMPOSITION_ITEM_TYPES)[number];

/** `numeric(18,3)`: positive, at most three decimals. */
const compositionQuantity = z.coerce
	.number()
	.positive()
	.refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6)
	.describe('Needed per one unit of the product, in the item unit; positive, at most 3 decimals');

/** One composition line a client sends. */
export const compositionLineSchema = z
	.object({
		itemType: z.enum(COMPOSITION_ITEM_TYPES).describe('`component` or `material`'),
		itemId: z.uuid().describe('A live component model or material'),
		quantity: compositionQuantity,
	})
	.strict();

/** `PUT /products/:id/components` body: the whole composition, in order. */
export const productComponentsSchema = z.object({
	lines: z
		.array(compositionLineSchema)
		.max(50)
		.refine((lines) => new Set(lines.map((line) => `${line.itemType}:${line.itemId}`)).size === lines.length)
		.describe('The whole composition in display order (at most 50, no item twice); an empty list clears it'),
});

/** `PATCH /products/:id/components/:rowId` body. */
export const updateCompositionLineSchema = z.object({ quantity: compositionQuantity }).strict();

/** `GET /products/:id/components` query (paginated, BE-9-1). */
export const compositionListQuerySchema = inventoryPaginationSchema.extend({
	itemType: z.enum(COMPOSITION_ITEM_TYPES).optional().describe('Only components or only materials'),
	search: z.string().trim().min(1).optional().describe('Case-insensitive partial match on name or SKU'),
	categoryId: z.uuid().optional().describe('Only items of this component or material category'),
	brand: z.string().trim().min(1).optional().describe('Only items of this brand (case-insensitive exact match)'),
	sortBy: z.enum(['position', 'name', 'sku', 'quantity']).optional().describe('Sort column (default `position`, the saved order)'),
	sortDir: z.enum(['asc', 'desc']).optional().describe('Sort direction'),
});
export type TCompositionListQuery = z.infer<typeof compositionListQuerySchema>;

/** Path of one composition row. */
export const compositionRowParamsSchema = z.object({
	id: z.uuid().describe('Product model id'),
	rowId: z.uuid().describe('Composition row id'),
});

export { idParamSchema } from './../../inventory/contracts/pagination.contract';
