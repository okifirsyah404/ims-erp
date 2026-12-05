import {
	CONDITION_CHECK_STATUSES,
	DISPOSAL_METHODS,
	INVENTORY_DOCUMENT_TYPES,
	ITEM_CONDITIONS,
	MAINTENANCE_STATUSES,
	MAINTENANCE_TYPES,
	TOOL_SET_STATUSES,
} from '@drizzle/schemas/inventory.schema';
import { z } from 'zod';

/**
 * Request schemas of the item operation endpoints (location, movements,
 * condition checks, maintenance, disposal, documents, tool sets).
 *
 * @remarks
 * Depreciation entries are gone from this module: `finance.asset_depreciations`
 * owns them (ADR-0024 Q15) and calls `ItemService.applyDepreciation`.
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const listQuery = z.object({
	page: z.coerce.number().int().positive().default(1).describe('1-based page number'),
	limit: z.coerce.number().int().positive().max(100).default(20).describe('Rows per page (max 100)'),
});

/** List filter for the disposal register (a web table). */
export const disposalListQuerySchema = listQuery.extend({
	sort: z
		.enum(['code', 'status', 'disposalDate', 'proceedsAmount', 'gainLoss', 'createdAt'])
		.default('createdAt')
		.describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

/** List filter for the tool-set register (a web table). */
export const toolSetListQuerySchema = listQuery.extend({
	sort: z
		.enum(['code', 'name', 'status', 'createdAt'])
		.default('createdAt')
		.describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

/** Path params of `DELETE /inventory/tool-sets/:id/items/:rowId`. */
export const toolSetRowParamSchema = z.object({
	id: z.string().uuid().describe('Id of the tool set'),
	rowId: z.string().uuid().describe('Id of the tool set row (`ItemToolSetLine.id`), not of the asset'),
});

/* ------------------------------ location ------------------------------- */

/** Places a ready unit into a warehouse storage. */
export const itemPlaceSchema = z.object({
	warehouseId: z.string().uuid().describe('Warehouse to place the asset in; must be linked to the caller organization'),
	storageId: z.string().uuid().nullish().describe('Storage inside that warehouse'),
	locationDescription: z.string().max(500).nullish().describe('Free-text location kept on the asset'),
});

/** Moves a ready unit to another warehouse storage. */
export const itemTransferSchema = z.object({
	toWarehouseId: z.string().uuid().describe('Destination warehouse; must be linked to the caller organization'),
	toStorageId: z.string().uuid().nullish().describe('Destination storage inside that warehouse'),
	notes: z.string().max(1000).nullish(),
});

/** Records an off-site move (`project_site`). */
export const itemMoveSchema = z.object({
	movementType: z.literal('project_site').describe('Only `project_site` can be recorded by hand'),
	fromLocation: z.string().nullish().describe('Origin; defaults to the location kept on the asset'),
	toLocation: z.string().nullish().describe('Destination; becomes the location kept on the asset'),
	notes: z.string().nullish(),
});

/* --------------------------- condition checks -------------------------- */

export const conditionCheckSchema = z.object({
	checkDate: day.describe('Day of the check, `YYYY-MM-DD`'),
	condition: z.enum(ITEM_CONDITIONS).describe('Condition found; becomes the current condition of the asset'),
	findings: z.string().nullish(),
	nextCheckDate: day.nullish().describe('When the next check is due, `YYYY-MM-DD`'),
	status: z.enum(CONDITION_CHECK_STATUSES).optional().describe('Defaults to `recorded`'),
});

/* ----------------------------- maintenances ---------------------------- */

export const maintenanceCreateSchema = z.object({
	maintenanceType: z.enum(MAINTENANCE_TYPES).default('preventive'),
	scheduledDate: day.nullish().describe('Planned day, `YYYY-MM-DD`'),
	performedDate: day.nullish().describe('Day the work was done, `YYYY-MM-DD`'),
	performedByEmployeeId: z.string().uuid().nullish().describe('Employee who did the work'),
	vendorName: z.string().nullish(),
	cost: z.number().int().min(0).default(0).describe('Cost of the service, in IDR minor units'),
	currencyCode: z.string().length(3).default('IDR').describe('Always `IDR`'),
	description: z.string().nullish(),
	status: z.enum(MAINTENANCE_STATUSES).default('scheduled').describe('`scheduled` and `in_progress` put the asset in status `maintenance`'),
	nextServiceDate: day.nullish().describe('When the next service is due, `YYYY-MM-DD`'),
	documentId: z.string().uuid().nullish().describe('Related document'),
});

/* ------------------------------- disposals ----------------------------- */

export const disposalCreateSchema = z.object({
	disposalDate: day.nullish().describe('Day of the disposal, `YYYY-MM-DD`'),
	disposalMethod: z.enum(DISPOSAL_METHODS).default('scrap'),
	proceedsAmount: z.number().int().min(0).default(0).describe('What the disposal brings in, in IDR minor units'),
	currencyCode: z.string().length(3).optional().describe('Defaults to the currency of the asset'),
	buyerName: z.string().nullish(),
});

/* ------------------------------- documents ----------------------------- */

/** Metadata that rides next to the uploaded `file` of a document upload. */
export const itemDocumentUploadSchema = z.object({
	documentType: z.enum(INVENTORY_DOCUMENT_TYPES).describe('What the file is'),
});

/* ------------------------------- tool sets ----------------------------- */

export const toolSetCreateSchema = z.object({
	name: z.string().min(1).describe('Tool set name'),
	description: z.string().nullish(),
	custodianEmployeeId: z.string().uuid().nullish().describe('Employee in charge of the kit'),
});

export const toolSetUpdateSchema = z
	.object({
		name: z.string().min(1).optional().describe('Tool set name'),
		description: z.string().nullable().optional(),
		custodianEmployeeId: z.string().uuid().nullable().optional().describe('Employee in charge of the kit'),
		status: z.enum(TOOL_SET_STATUSES).optional().describe('`lent` and `available` are also flipped by the borrowing workflow'),
	})
	.refine((d) => Object.keys(d).length > 0, {
		message: 'At least one field is required',
	});

export const toolSetItemAddSchema = z.object({
	itemId: z.string().uuid().describe('The asset to add; must belong to the caller organization and not be in the set already'),
	quantity: z.number().positive().default(1),
});

export type TItemPlaceInput = z.infer<typeof itemPlaceSchema>;
export type TItemTransferInput = z.infer<typeof itemTransferSchema>;
export type TItemMoveInput = z.infer<typeof itemMoveSchema>;
export type TConditionCheckInput = z.infer<typeof conditionCheckSchema>;
export type TMaintenanceCreateInput = z.infer<typeof maintenanceCreateSchema>;
export type TDisposalCreateInput = z.infer<typeof disposalCreateSchema>;
export type TToolSetCreateInput = z.infer<typeof toolSetCreateSchema>;
export type TToolSetUpdateInput = z.infer<typeof toolSetUpdateSchema>;
