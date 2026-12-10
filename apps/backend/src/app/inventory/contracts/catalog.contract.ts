import { z } from 'zod';
import { ITEM_UNITS } from '@drizzle/schemas/product.schema';
import { firstUnitFields } from '@shared/units/unit.contract';

/**
 * Request schemas of the inventory catalogs (ADR-0036, BE-9-1):
 * `/inventory/components` (component models with units) and
 * `/inventory/materials` (quantities only).
 */

const booleanQuery = z
	.union([z.boolean(), z.enum(['true', 'false'])])
	.transform((value) => value === true || value === 'true')
	.optional();

/** List filter shared by both catalogs. */
export const catalogListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, starting at 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page (1-100)'),
	search: z.string().min(1).optional().describe('Case-insensitive partial match on SKU, name or brand'),
	categoryId: z.uuid().optional().describe('Only items of this category'),
	activeOnly: booleanQuery.describe('`true`: only items offered for new documents'),
	status: z.enum(['all', 'active', 'inactive']).optional().describe('Lifecycle filter on `isActive`; wins over `activeOnly`'),
	minPrice: z.coerce.number().int().min(0).optional().describe('Lowest selling price, IDR minor units, inclusive'),
	maxPrice: z.coerce.number().int().min(0).optional().describe('Highest selling price, IDR minor units, inclusive'),
	minStock: z.coerce.number().min(0).optional().describe('Lowest units in stock (components) or quantity on hand (materials), inclusive'),
	maxStock: z.coerce.number().min(0).optional().describe('Highest units in stock (components) or quantity on hand (materials), inclusive'),
	sortBy: z.enum(['name', 'code', 'price']).optional().describe('Sort column (default `name`)'),
	sortDir: z.enum(['asc', 'desc']).optional().describe('Sort direction'),
	includeArchived: booleanQuery.describe('`true` also lists archived items'),
});
export type TCatalogListQuery = z.infer<typeof catalogListQuerySchema> & { storableIn?: string; warehouseId?: string };

/**
 * `GET /inventory/materials`: the shared filter plus the BE-9-2 storage filter
 * and a warehouse filter. Components have no warehouse filter: a warehouse
 * holds their units, listed by `/inventory/component-units` (BE-8-2).
 */
export const materialListQuerySchema = catalogListQuerySchema.extend({
	warehouseId: z.uuid().optional().describe('Only materials with a balance in this warehouse; each row then carries `quantityOnHand` of that warehouse'),
	storableIn: z
		.uuid()
		.optional()
		.describe('Only materials that may be stocked in this warehouse: no storage warehouse (`null`) or exactly this one (BE-9-2)'),
});

const catalogCommon = {
	organizationId: z.string().min(1).nullable().optional().describe('Owning organization; only an application admin may choose it (or `null` for a global item)'),
	sku: z.string().min(1).max(64).describe('Manufacturer/business SKU, unique per catalog and organization; immutable'),
	name: z.string().min(1),
	description: z.string().nullable().optional(),
	categoryId: z.uuid().nullable().optional().describe('Category of this catalog; it must exist and be live'),
	brand: z.string().trim().max(100).nullable().optional(),
	unitLabel: z.enum(ITEM_UNITS).default('pcs').describe('Unit of measure'),
	isActive: z.boolean().default(true).describe('Offered for new documents'),
	barcode: z.string().nullable().optional(),
	sellingPrice: z.coerce.number().int().min(0).default(0).describe('Selling price, IDR minor units (rupiah × 100)'),
	purchasePrice: z.coerce.number().int().min(0).default(0).describe('Purchase price, IDR minor units (rupiah × 100)'),
	currencyCode: z.string().length(3).default('IDR').describe('Always `IDR`'),
};

/** `POST /inventory/components`: a component model, optionally with its first unit. */
export const createComponentModelSchema = z
	.object({
		...catalogCommon,
		...firstUnitFields,
		specification: z.string().max(4000).nullable().optional(),
		warrantyMonths: z.coerce.number().int().min(0).max(120).nullable().optional().describe('Standard customer warranty in months (0-120)'),
	})
	.strict();

/** `PATCH /inventory/components/:id`. */
export const updateComponentModelSchema = z
	.object({
		name: z.string().min(1).optional(),
		description: z.string().nullable().optional(),
		categoryId: z.uuid().nullable().optional(),
		brand: z.string().trim().max(100).nullable().optional(),
		specification: z.string().max(4000).nullable().optional(),
		unitLabel: z.enum(ITEM_UNITS).optional(),
		isActive: z.boolean().optional(),
		warrantyMonths: z.coerce.number().int().min(0).max(120).nullable().optional(),
		barcode: z.string().nullable().optional(),
		sellingPrice: z.coerce.number().int().min(0).optional(),
		purchasePrice: z.coerce.number().int().min(0).optional(),
		currencyCode: z.string().length(3).optional(),
	})
	.strict();

/** `numeric(18,3)` decimal as typed, stored as a string. */
const quantity = z.coerce
	.number()
	.min(0)
	.refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6)
	.transform((value) => value.toFixed(3));

/** `POST /inventory/materials`: a material, optionally with an opening quantity. */
export const createMaterialSchema = z
	.object({
		...catalogCommon,
		minStockQty: quantity.default('0.000').describe('Low-stock threshold (up to 3 decimals)'),
		openingQuantity: z.coerce.number().positive().optional().describe('Opening quantity posted as a receipt into `openingWarehouseId` at the purchase price'),
		openingWarehouseId: z.uuid().optional().describe('Warehouse of the opening quantity (required with it); must be the storage warehouse when one is set'),
		storageWarehouseId: z
			.uuid()
			.nullable()
			.default(null)
			.describe('The one live warehouse the material may be stocked in; `null` (default) = every warehouse (BE-9-2)'),
	})
	.strict();

/** `PATCH /inventory/materials/:id`. */
export const updateMaterialSchema = z
	.object({
		name: z.string().min(1).optional(),
		description: z.string().nullable().optional(),
		categoryId: z.uuid().nullable().optional(),
		brand: z.string().trim().max(100).nullable().optional(),
		unitLabel: z.enum(ITEM_UNITS).optional(),
		isActive: z.boolean().optional(),
		minStockQty: quantity.optional(),
		storageWarehouseId: z
			.uuid()
			.nullable()
			.optional()
			.describe('Change the storage warehouse (live warehouse) or `null` for every warehouse; refused while another warehouse holds stock of the material (BE-9-2)'),
		barcode: z.string().nullable().optional(),
		sellingPrice: z.coerce.number().int().min(0).optional(),
		purchasePrice: z.coerce.number().int().min(0).optional(),
		currencyCode: z.string().length(3).optional(),
	})
	.strict();
