import { z } from 'zod';
import {
	ADJUSTMENT_STATUSES,
	ADJUSTMENT_TYPES,
	ADJUSTMENT_UNIT_OUTCOMES,
} from '@drizzle/schemas/inventory.schema';
import { inventoryPaginationSchema } from './pagination.contract';

/**
 * Request schemas for the stock adjustment document workflow.
 *
 * @remarks
 * The body never carries `organizationId`, `requestedBy`, `approvedBy`, or
 * `status`: all four are decided by the service from the guard-resolved
 * context, because a client that could set them could approve its own
 * adjustment and defeat the workflow.
 */

/**
 * A non-negative counted quantity, at the column's `numeric(18,3)` scale.
 *
 * @remarks
 * Zero is **allowed** — unlike a movement quantity — because a recount line
 * legitimately records "the count is still 0". Such a line posts no movement,
 * which is the service's job, not the schema's.
 */
export const countedQuantitySchema = z.coerce
	.number()
	.min(0)
	.transform((value) => value.toFixed(3));

/**
 * One adjustment line.
 *
 * @remarks
 * A material line carries `quantityAfter`, the counted **total**, not a delta:
 * the service snapshots the current on-hand as `quantityBefore` and derives
 * direction from their difference. A product or component line names units
 * instead (ERP-0320, owner decision 2026-12-07): `removedUnits` become `lost`
 * or `damaged`, `addedSerialNumbers` become new `in_stock` units at
 * `unitCost`.
 */
export const adjustmentLineSchema = z.object({
	itemType: z.enum(['product', 'component', 'material']).describe('Catalog of `itemId` (ADR-0036)'),
	itemId: z.uuid().describe('Catalog item adjusted; it may appear once per storage'),
	binId: z.uuid().nullable().optional().describe('Storage inside the warehouse (for a product or component: where added units are placed)'),
	quantityAfter: countedQuantitySchema.optional().describe('Material only, required there: counted total the stock should become (0 or more); not a delta'),
	removedUnits: z
		.array(
			z.object({
				serialNumber: z.string().trim().min(1).max(128).describe('Serial of an `in_stock` unit of the warehouse'),
				outcome: z.enum(ADJUSTMENT_UNIT_OUTCOMES).describe('`lost` leaves stock at the unit cost; `damaged` stays on hand, never available'),
			}),
		)
		.max(500)
		.optional()
		.describe('Product or component only: units the line removes'),
	addedSerialNumbers: z
		.array(z.string().trim().min(1).max(128))
		.max(500)
		.optional()
		.describe('Product or component only: new serials created `in_stock` at `unitCost` when the adjustment posts'),
	/**
	 * Cost an increase enters stock at, IDR minor units (opening stock,
	 * ADR-0011 §6). Absent = the current moving average (materials).
	 */
	unitCost: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().optional().describe('Cost an increase enters stock at, IDR minor units (added serials: each new unit\'s own cost); null = the current average (materials) or entered at approval. Dropped unless the caller holds `product:read_cost`'),
	note: z.string().max(1000).nullable().optional().describe('Note on the line'),
});

/**
 * Body for raising an adjustment.
 *
 * @remarks
 * `lines` is required and non-empty: a document with no lines could be approved
 * and posted while doing nothing, which would be an audit dead end.
 */
export const createAdjustmentSchema = z.object({
	warehouseId: z.uuid().describe("Warehouse whose stock is adjusted; it must be linked to the caller's organization (application admins are exempt)"),
	adjustmentType: z.enum(ADJUSTMENT_TYPES).describe('`increase`, `decrease` or `recount`'),
	reasonCode: z.string().max(64).nullable().optional().describe('Why the adjustment is made'),
	notes: z.string().max(2000).nullable().optional(),
	lines: z.array(adjustmentLineSchema).min(1).describe('At least one line'),
});

/** Body for replacing a draft's lines. */
export const setAdjustmentLinesSchema = z.object({
	lines: z.array(adjustmentLineSchema).min(1).describe('The new, complete set of lines (at least one)'),
});

/**
 * Body of approve (PH-ADJ, FU8): optional unit costs in IDR minor units per
 * line id, for lines that add stock. Only `product:read_cost` holders' costs
 * are kept; blanks take the balance's average cost.
 */
export const approveAdjustmentSchema = z.object({
	costs: z.record(z.uuid(), z.number().int().positive()).optional().describe("Unit cost in IDR minor units by line id, for lines that add stock. Only used when the approver holds `product:read_cost`; blanks take the balance's average cost"),
});

/** Body of reject: the reason is required (FU8). */
export const rejectAdjustmentSchema = z.object({
	reason: z.string().trim().min(1).max(1000).describe('Why it is rejected; shown on the document'),
});

/** List filter for adjustment documents. */
export const adjustmentListQuerySchema = inventoryPaginationSchema.extend({
	warehouseId: z.uuid().optional().describe('Only adjustments of this warehouse'),
	status: z.enum(ADJUSTMENT_STATUSES).optional().describe('Only this status'),
	adjustmentType: z.enum(ADJUSTMENT_TYPES).optional().describe('Only this type'),
	search: z.string().min(1).optional().describe('Text search over the document'),
	sort: z
		.enum(['code', 'status', 'adjustmentType', 'requestedAt', 'approvedAt', 'postedAt', 'createdAt'])
		.default('createdAt')
		.describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

/** Request types inferred from the schemas above. */
export type TCreateAdjustmentRequest = z.infer<
	typeof createAdjustmentSchema
>;
export type TSetAdjustmentLinesRequest = z.infer<
	typeof setAdjustmentLinesSchema
>;
export type TAdjustmentListQuery = z.infer<typeof adjustmentListQuerySchema>;
