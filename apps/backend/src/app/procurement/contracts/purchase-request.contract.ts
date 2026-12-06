import { z } from 'zod';
import { quantityToMilli } from '@utils/money.util';
import { catalogItemTypeSchema } from '@shared/catalog/catalog-item';
import { PURCHASE_REQUEST_STATUSES } from '@drizzle/schemas/procurement.schema';

/**
 * Request schemas for purchase requests (`/purchase-requests`, M05,
 * 2026-11-15). Money is integer IDR minor units; quantities carry at most three
 * decimals; business dates are Jakarta `YYYY-MM-DD` strings.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

const businessDate = z.iso.date();

const quantity = z
	.union([z.number(), z.string().trim()])
	.transform(String)
	.refine((value) => {
		try {
			const milli = quantityToMilli(value);
			return milli > 0n && milli <= 1_000_000_000n;
		} catch {
			return false;
		}
	}, 'Quantity must be above 0 with at most three decimals');

/**
 * One requested line: an item of the master, or free text (`name` + `unit`)
 * that purchasing maps to an item when putting it on a purchase order.
 */
export const purchaseRequestLineSchema = z
	.object({
		itemType: catalogItemTypeSchema.nullish().transform((value) => value ?? null),
		itemId: z.uuid().nullish().transform((value) => value ?? null).describe('Active catalog item of `itemType`; omit both for a free-text line'),
		/** Required for a free-text line; ignored for an item (the item's name is used). */
		name: optionalText(300).describe('Required for a free-text line; ignored for an item (its name is used)'),
		unit: optionalText(32).describe('Unit label; required for a free-text line'),
		quantity: quantity.describe('Quantity above 0 with at most three decimals (number or string)'),
		/** Defaults to the item's purchase price, or 0 for free text. */
		estimatedUnitPrice: z
			.number()
			.int()
			.min(0)
			.max(Number.MAX_SAFE_INTEGER)
			.nullish()
			.describe('Estimated unit price in IDR minor units; defaults to the item purchase price, or 0 for free text'),
		specification: optionalText(4000).describe('Specification; defaults to the item specification'),
		notes: optionalText(1000).describe('Line note'),
	})
	.refine((line) => (line.itemType === null) === (line.itemId === null), {
		message: 'itemType and itemId go together',
		path: ['itemId'],
	})
	.refine((line) => line.itemId !== null || (line.name !== null && line.unit !== null), {
		message: 'A free-text line needs a name and a unit',
		path: ['name'],
	});

export const purchaseRequestBodySchema = z
	.object({
		subject: z.string().trim().min(1).max(200).describe('What is being requested'),
		justification: optionalText(4000).describe('Why it is needed'),
		projectName: optionalText(200).describe('Free-text project the goods are for'),
		/** Defaults to today (Jakarta). */
		requestDate: businessDate.nullish().describe('Date of the request, `YYYY-MM-DD`; defaults to today (Asia/Jakarta)'),
		neededBy: businessDate.nullish().transform((value) => value ?? null).describe('Date the goods are needed by; not before the request date'),
		lines: z.array(purchaseRequestLineSchema).min(1).max(200).describe('1 to 200 lines'),
	})
	.refine((body) => !body.neededBy || !body.requestDate || body.neededBy >= body.requestDate, {
		message: 'Needed by cannot be before the request date',
		path: ['neededBy'],
	});

export const purchaseRequestDecisionSchema = z
	.object({
		decision: z.enum(['approve', 'reject']).describe('`approve` or `reject`'),
		reason: z.string().trim().max(1000).optional().describe('Required when rejecting'),
	})
	.refine((value) => value.decision === 'approve' || (value.reason?.length ?? 0) > 0, {
		message: 'A reason is required when rejecting',
		path: ['reason'],
	});

export const purchaseRequestCancelSchema = z.object({
	reason: z.string().trim().min(1).max(1000).describe('Why the request is rejected or cancelled'),
});

/** Server-side sort of the list endpoint (whitelisted columns, id tie-breaker). */
const purchaseRequestSortSchema = z.enum(['code', 'status', 'requestDate', 'neededBy', 'createdAt']).default('createdAt');
const purchaseRequestOrderSchema = z.enum(['asc', 'desc']).default('desc');

export const purchaseRequestListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	/** Code, subject, project or requester name. */
	search: z.string().trim().max(100).optional().describe('Matches code, subject, project or requester name'),
	status: z.enum(PURCHASE_REQUEST_STATUSES).optional().describe('Only requests in this status'),
	/** Only the caller's own requests. */
	mine: z
		.enum(['true', 'false'])
		.optional()
		.transform((value) => value === 'true')
		.describe('`true` lists only the caller’s own requests'),
	sort: purchaseRequestSortSchema.describe('Sort column'),
	order: purchaseRequestOrderSchema.describe('Sort direction'),
});

/** Item search of the request form. */
export const requestableItemsQuerySchema = z.object({
	search: z.string().trim().min(1).max(100).optional().describe('Matches SKU or name; at most 20 items are returned'),
});

/** Approved lines not yet on a live purchase order (the PO form's picker). */
export const openLinesQuerySchema = z.object({
	search: z.string().trim().max(100).optional().describe('Matches request code, request subject, line name or SKU'),
	purchaseRequestId: z.uuid().optional().describe('Only lines of this purchase request'),
	limit: z.coerce.number().int().min(1).max(200).default(100).describe('Maximum lines, 1 to 200'),
});

export type TPurchaseRequestBody = z.output<typeof purchaseRequestBodySchema>;
export type TPurchaseRequestLine = z.output<typeof purchaseRequestLineSchema>;
export type TPurchaseRequestDecision = z.output<typeof purchaseRequestDecisionSchema>;
export type TPurchaseRequestListQuery = z.output<typeof purchaseRequestListQuerySchema>;
export type TOpenLinesQuery = z.output<typeof openLinesQuerySchema>;
