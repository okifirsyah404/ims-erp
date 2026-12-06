import { z } from 'zod';
import { docDate, docEnum, docId, docMoney, docTimestamp } from '@http/openapi-fields';

/**
 * Request and response schemas shared by the two unit sub-resources
 * (`/products/:id/units`, `/inventory/components/:id/units`; BE-9-1).
 *
 * @remarks
 * Each module validates the status vocabulary of its own table; the shapes
 * here are the common columns of `product.product_units` and
 * `inventory.component_units`.
 */

const businessDate = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.describe('Business date, `YYYY-MM-DD` (Asia/Jakarta)');

/** `GET …/:id/units` query. */
export const unitListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, starting at 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page (1-100)'),
	status: z.string().min(1).optional().describe('Only units in this status'),
	storageWarehouseId: z.uuid().optional().describe('Only units stored in this warehouse now'),
	serialNumber: z.string().trim().min(1).optional().describe('Case-insensitive partial match on the serial number'),
	sortBy: z.enum(['serialNumber', 'status', 'acquiredOn', 'createdAt']).optional().describe('Sort column (default `serialNumber`)'),
	sortDir: z.enum(['asc', 'desc']).optional().describe('Sort direction'),
});
export type TUnitListQuery = z.infer<typeof unitListQuerySchema>;

/** The storage fields of a first unit sent with the catalog create (BE-9-1 "create with a first unit"). */
export const firstUnitFields = {
	serialNumber: z.string().trim().min(1).max(200).optional().describe('Serial number of a first unit; with it `storageWarehouseId` is required and the unit is created `in_stock` in the same transaction'),
	storageWarehouseId: z.uuid().optional().describe('Storage warehouse of the first unit (required with `serialNumber`)'),
	binId: z.uuid().nullable().optional().describe('Bin of the first unit inside its storage warehouse'),
};

/** `POST …/:id/units` body: a unit enters `in_stock` in a warehouse. */
export const addUnitSchema = z
	.object({
		serialNumber: z.string().trim().min(1).max(200).describe('Serial number; unique among the live units of this table'),
		storageWarehouseId: z.uuid().describe('Warehouse the unit is stored in'),
		binId: z.uuid().nullable().optional().describe('Bin inside that warehouse'),
		acquiredOn: businessDate.nullable().optional().describe('Procurement date'),
		supplierWarrantyExpiresOn: businessDate.nullable().optional().describe('End of the supplier warranty; not before `acquiredOn`'),
		unitCost: z.number().int().min(0).nullable().optional().describe('Acquisition cost, IDR minor units; kept only for `product:read_cost` holders (otherwise the purchase price)'),
		notes: z.string().max(2000).nullable().optional(),
	})
	.strict();
export type TAddUnitInput = z.infer<typeof addUnitSchema>;

/** `PATCH /inventory/components/:id/units/:unitId` body. */
export const updateComponentUnitSchema = z
	.object({
		binId: z.uuid().nullable().optional().describe('Bin inside the storage warehouse; refused while the unit is outside a warehouse'),
		notes: z.string().max(2000).nullable().optional(),
	})
	.strict();

/** `PATCH /products/:id/units/:unitId` body: also the installation period (BE-3-5). */
export const updateProductUnitSchema = updateComponentUnitSchema
	.extend({
		installationStartedAt: z.coerce.date().nullable().optional().describe('Start of the installation at the customer (ISO 8601)'),
		installationFinishedAt: z.coerce.date().nullable().optional().describe('End of the installation; not before the start'),
	})
	.strict();
export type TUpdateProductUnitInput = z.infer<typeof updateProductUnitSchema>;

/** Path of a unit route: the model and the unit. */
export const unitParamsSchema = z.object({
	id: z.uuid().describe('Catalog model id'),
	unitId: z.uuid().describe('Unit id; a unit of another model answers 404'),
});

/** Columns every unit row returns. */
export const unitBaseShape = {
	id: docId('Unit id'),
	serialNumber: z.string(),
	status: z.string().describe('Unit status of its table'),
	storageWarehouseId: z.string().nullable().describe('Warehouse the unit is stored in now; `null` = not in a warehouse'),
	storageWarehouseName: z.string().nullable(),
	binId: z.string().nullable(),
	binName: z.string().nullable(),
	acquiredOn: docDate('Procurement date').nullable(),
	warrantyExpiresOn: docDate('Customer warranty end').nullable(),
	supplierWarrantyExpiresOn: docDate('Supplier warranty end').nullable(),
	customerId: z.string().nullable().describe('Customer holding the unit (sold units)'),
	purchaseOrderLineId: z.string().nullable(),
	movementId: z.string().nullable(),
	unitCost: docMoney('Acquisition cost; `null` without `product:read_cost`').nullable(),
	notes: z.string().nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp().nullable(),
};

/** The model summary a unit detail carries. */
export const unitModelSchema = z.object({
	id: docId('Model id'),
	code: z.string(),
	sku: z.string(),
	name: z.string(),
});

/** Re-export for the module response contracts. */
export { docEnum };
