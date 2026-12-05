import { PURCHASE_RETURN_STATUSES } from '@drizzle/schemas/procurement.schema';
import { quantityToMilli } from '@utils/money.util';
import { z } from 'zod';

/**
 * Request schemas for purchase returns (`/purchase-returns`, ERP-0068).
 * Quantities carry at most three decimals; business dates are Jakarta
 * `YYYY-MM-DD` strings.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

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

export const purchaseReturnLineSchema = z.object({
	goodsReceiptItemId: z.uuid().describe('Goods receipt line the goods come from (`items[].id` of `returnable-receipts`); each line at most once'),
	quantity: quantity.describe('Quantity returned, above 0 with at most three decimals; not more than is still returnable on the line'),
	/** One per unit for serialized items, taken from the goods receipt line. */
	serialNumbers: z
		.array(z.string().trim().min(1).max(100))
		.max(10_000)
		.nullish()
		.describe('Serial numbers, exactly one per unit, chosen from the line’s returnable serials; required for a serialized item'),
});

export const purchaseReturnBodySchema = z.object({
	goodsReceiptId: z.uuid().describe('Goods receipt the goods are returned from; its purchase order must be received or partially received'),
	/** Defaults to today (Jakarta). */
	returnDate: z.iso.date().nullish().describe('Return date, `YYYY-MM-DD`; defaults to today (Asia/Jakarta)'),
	reason: z.string().trim().min(1).max(2000).describe('Why the goods go back to the supplier'),
	notes: optionalText(2000).describe('Notes'),
	lines: z.array(purchaseReturnLineSchema).min(1).max(200).describe('1 to 200 lines'),
});

export const purchaseReturnDecisionSchema = z
	.object({
		decision: z.enum(['approve', 'reject']).describe('`approve` numbers the return; `reject` sends it back to draft'),
		reason: z.string().trim().max(1000).optional().describe('Required when rejecting'),
	})
	.refine((value) => value.decision === 'approve' || (value.reason?.length ?? 0) > 0, {
		message: 'A reason is required when rejecting',
		path: ['reason'],
	});

export const purchaseReturnShipSchema = z.object({
	/** The day the goods left; defaults to today (Jakarta). */
	shipDate: z.iso.date().nullish().describe('Day the goods left, `YYYY-MM-DD`; defaults to today (Asia/Jakarta)'),
});

export const purchaseReturnCancelSchema = z.object({ reason: z.string().trim().min(1).max(1000).describe('Why the return is cancelled') });

/** Server-side sort of the list endpoint (whitelisted columns, id tie-breaker). */
const purchaseReturnSortSchema = z.enum(['code', 'status', 'returnDate', 'createdAt']).default('createdAt');
const purchaseReturnOrderSchema = z.enum(['asc', 'desc']).default('desc');

export const purchaseReturnListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	search: z.string().trim().max(100).optional().describe('Matches return number, reason, goods receipt number, PO number or supplier name'),
	status: z.enum(PURCHASE_RETURN_STATUSES).optional().describe('Only returns in this status'),
	goodsReceiptId: z.uuid().optional().describe('Only returns of this goods receipt'),
	sort: purchaseReturnSortSchema.describe('Sort column'),
	order: purchaseReturnOrderSchema.describe('Sort direction'),
});

/** Search box of the returnable receipts picker. */
export const returnableReceiptsQuerySchema = z.object({
	search: z.string().trim().max(100).optional().describe('Filters the goods receipts (receipt number, supplier delivery reference, PO number or supplier name)'),
});

export type TPurchaseReturnBody = z.output<typeof purchaseReturnBodySchema>;
export type TPurchaseReturnDecision = z.output<typeof purchaseReturnDecisionSchema>;
export type TPurchaseReturnListQuery = z.output<typeof purchaseReturnListQuerySchema>;
