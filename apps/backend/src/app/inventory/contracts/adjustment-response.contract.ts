import { z } from 'zod';
import { ADJUSTMENT_STATUSES, ADJUSTMENT_TYPES } from '@drizzle/schemas/inventory.schema';
import { docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { stockQuantity } from './stock-response.contract';

/**
 * Response bodies of the stock adjustment routes (`/stock/adjustments`) as
 * `/docs` publishes them. They describe the service's return types (drizzle
 * rows, JSON-encoded); the controller checks each with `AssertDoc<DocFits<.>>`.
 */

/** `data` of the list and of the status transitions: an adjustment document header. */
export const stockAdjustmentSchema = z
	.object({
		id: docId('Adjustment id'),
		organizationId: z.string().nullable().describe('Organization that raised the document'),
		code: z.string().describe('Document number'),
		warehouseId: docId('Warehouse whose stock is adjusted').nullable(),
		adjustmentType: docEnum(ADJUSTMENT_TYPES, '`increase`, `decrease` or `recount` (lines hold counted totals)'),
		status: docEnum(ADJUSTMENT_STATUSES, 'Workflow: draft -> submitted -> approved -> posted; submitted may be rejected; draft or submitted may be cancelled'),
		reasonCode: z.string().nullable().describe('Why the adjustment is made, e.g. `opening_stock`'),
		notes: z.string().nullable(),
		requestedBy: docUserId('User who raised the document').nullable(),
		requestedAt: docTimestamp('When the document was raised'),
		approvedBy: docUserId('User who approved it').nullable(),
		approvedAt: docTimestamp().nullable(),
		postedAt: docTimestamp('When the movements were written; null until posted').nullable(),
		rejectionReason: z.string().nullable().describe('Why the approver rejected it'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.describe('A stock adjustment document')
	.meta({ id: 'StockAdjustment' });

/** One row of the adjustment list: the document plus the requester's name (U-3). */
export const stockAdjustmentListItemSchema = stockAdjustmentSchema
	.extend({
		requestedByName: z.string().nullable().describe('Display name of the requester; null when none or the user is gone'),
	})
	.describe('A stock adjustment document in the list')
	.meta({ id: 'StockAdjustmentListItem' });

/** One line of an adjustment. */
export const stockAdjustmentLineSchema = z
	.object({
		id: docId('Line id'),
		organizationId: z.string().nullable(),
		stockAdjustmentId: docId('Owning adjustment'),
		itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036); null for a line without a catalog item'),
		itemId: z.string().nullable().describe('Catalog item id of `itemType`; null for a line without a catalog item'),
		binId: docId('Storage inside the warehouse').nullable(),
		quantityBefore: stockQuantity('On-hand quantity the system had when the line was written'),
		quantityAfter: stockQuantity('Counted total the stock becomes; not a delta'),
		unitCost: docMoney('Cost an increase enters stock at, IDR minor units; null = the current moving average. Returned as null unless the caller holds `product:read_cost`').nullable(),
		note: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.describe('One line of a stock adjustment')
	.meta({ id: 'StockAdjustmentLine' });

/** `data` of the document routes that return lines: the header, its lines and display helpers. */
export const stockAdjustmentDetailSchema = z
	.object({
		adjustment: stockAdjustmentSchema,
		lines: z.array(stockAdjustmentLineSchema),
		names: z
			.object({
				products: z.record(z.string(), z.object({ name: z.string(), sku: z.string() })).describe('Product name and SKU by product id'),
				people: z.record(z.string(), z.string()).describe('Display name by user id (requester, approver)'),
			})
			.optional()
			.describe('Display names for the ids on the document; only the single-document read fills it'),
		averageCosts: z
			.record(z.string(), docMoney().nullable())
			.optional()
			.describe('Moving-average cost of each line\'s balance by line id (null = none yet); only the single-document read fills it, and only for callers with `product:read_cost`'),
		units: z
			.record(
				z.string(),
				z.array(
					z.object({
						serialNumber: z.string().describe('Serial of the unit'),
						outcome: z.enum(['lost', 'damaged']).nullable().describe('What a removed unit becomes when the adjustment posts; null for an added serial'),
						productUnitId: docId('The product unit (removed: set at draft; added: set when posted)').nullable(),
						componentUnitId: docId('The component unit (removed: set at draft; added: set when posted)').nullable(),
					}),
				),
			)
			.optional()
			.describe('ERP-0320: units of each product or component line by line id (removed units and added serials); filled by every document route that returns lines except posting an already-posted document'),
	})
	.describe('An adjustment with its lines');

/** `data` of `POST /stock/adjustments/import`. */
export const openingStockImportResultSchema = z
	.object({
		imported: z.number().int().describe('Lines imported; 0 when any row failed'),
		errors: z
			.array(
				z.object({
					row: z.number().int().describe('Spreadsheet row'),
					code: z.string().describe('Error code, e.g. `warehouseUnknown`, `productUnknown`, `quantityInvalid`'),
					value: z.string().describe('The cell text that caused it'),
				}),
			)
			.describe('Every wrong row; the import is all rows or none'),
		adjustmentId: docId('The draft adjustment created').optional(),
		adjustmentCode: z.string().optional().describe('Number of the draft adjustment created'),
	})
	.describe('Outcome of the opening stock import');
