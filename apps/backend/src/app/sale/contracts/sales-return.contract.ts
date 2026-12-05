import { RETURN_CONDITIONS, RETURN_STATUSES } from '@drizzle/schemas/sale.schema';
import { quantityToMilli } from '@utils/money.util';
import { z } from 'zod';

/**
 * Request schemas for sales returns (`/sales-returns`, ERP-0065).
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

export const salesReturnLineSchema = z.object({
	deliveryNoteItemId: z.uuid().describe('The delivery note line the goods come back from; a stock-tracked line, used once per return'),
	quantity: quantity.describe('Above 0, at most three decimals; not more than what is still returnable on the delivery line'),
	/** One per unit for serialized items, taken from the delivery line. */
	serialNumbers: z
		.array(z.string().trim().min(1).max(100))
		.max(10_000)
		.nullish()
		.describe('One unique serial number per unit for a serialized item, taken from the delivery line'),
});

export const salesReturnBodySchema = z.object({
	deliveryNoteId: z.uuid().describe('A shipped or delivered delivery note'),
	/** Where the goods come back to; defaults to the delivery note's warehouse. */
	warehouseId: z.uuid().nullish().describe('Warehouse that receives the goods; defaults to the delivery note’s warehouse'),
	/** Defaults to today (Jakarta). */
	returnDate: z.iso.date().nullish().describe('Return date (`YYYY-MM-DD`); defaults to today (Asia/Jakarta)'),
	reason: z.string().trim().min(1).max(2000).describe('Why the goods come back'),
	notes: optionalText(2000).describe('Internal notes'),
	lines: z.array(salesReturnLineSchema).min(1).max(200).describe('1–200 lines'),
});

export const salesReturnDecisionSchema = z
	.object({
		decision: z.enum(['approve', 'reject']).describe('`approve` numbers the return; `reject` sends it back to draft'),
		reason: z.string().trim().max(1000).optional().describe('Required when rejecting'),
	})
	.refine((value) => value.decision === 'approve' || (value.reason?.length ?? 0) > 0, {
		message: 'A reason is required when rejecting',
		path: ['reason'],
	});

export const salesReturnReceiveSchema = z.object({
	/** The day the goods arrived; defaults to today (Jakarta). */
	receivedDate: z.iso.date().nullish().describe('Day the goods arrived (`YYYY-MM-DD`); defaults to today (Asia/Jakarta)'),
	/** One entry per return line: its condition and, optionally, the storage it goes into. */
	lines: z
		.array(
			z.object({
				salesReturnItemId: z.uuid().describe('A line of this return'),
				condition: z.enum(RETURN_CONDITIONS).describe('`good` goes back to sellable stock, `damaged` as damaged stock'),
				binId: z.uuid().nullish().describe('Active storage of the return’s warehouse to put the goods into'),
			}),
		)
		.min(1)
		.max(200)
		.describe('Exactly one entry per line of the return'),
});

export const salesReturnCancelSchema = z.object({ reason: z.string().trim().min(1).max(1000).describe('Why the return is cancelled') });

/** Server-side sort of the list endpoint (whitelisted columns, id tie-breaker). */
const salesReturnSortSchema = z
	.enum(['code', 'status', 'returnDate', 'createdAt'])
	.default('createdAt');
const salesReturnOrderSchema = z.enum(['asc', 'desc']).default('desc');

export const salesReturnListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1–100'),
	search: z.string().trim().max(100).optional().describe('Matches return code, reason, delivery note code, order code or customer name'),
	status: z.enum(RETURN_STATUSES).optional().describe('Only returns in this status'),
	deliveryNoteId: z.uuid().optional().describe('Only returns of this delivery note'),
	sort: salesReturnSortSchema.describe('Sort column'),
	order: salesReturnOrderSchema.describe('Sort direction'),
});

/** `:id` of a sales return. */
export const salesReturnIdParamSchema = z.object({ id: z.uuid().describe('Sales return id') });

/** `GET /sales/returns/returnable-deliveries`. */
export const returnableDeliveriesQuerySchema = z.object({
	search: z.string().trim().max(100).optional().describe('Matches delivery note code, recipient, project name or order code'),
});

export type TSalesReturnBody = z.output<typeof salesReturnBodySchema>;
export type TSalesReturnDecision = z.output<typeof salesReturnDecisionSchema>;
export type TSalesReturnReceive = z.output<typeof salesReturnReceiveSchema>;
export type TSalesReturnListQuery = z.output<typeof salesReturnListQuerySchema>;
