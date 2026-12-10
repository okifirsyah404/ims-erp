import { z } from 'zod';
import { quantityToMilli } from '@utils/money.util';
import { catalogItemTypeSchema } from '@shared/catalog/catalog-item';
import {
	PO_VAT_MODES,
	PURCHASE_CATEGORIES,
	PURCHASE_ORDER_STATUSES,
} from '@drizzle/schemas/procurement.schema';

/**
 * Request schemas for purchase orders (`/purchase-orders`, ADR-0011 step
 * 4a). Money is integer IDR minor units; quantities carry at most three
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

export const purchaseOrderLineSchema = z.object({
	itemType: catalogItemTypeSchema,
	itemId: z.uuid().describe('Active catalog item of `itemType`'),
	quantity: quantity.describe('Quantity above 0 with at most three decimals (number or string)'),
	/** Defaults to the item's purchase price. */
	unitPrice: z
		.number()
		.int()
		.min(0)
		.max(Number.MAX_SAFE_INTEGER)
		.nullish()
		.describe('Unit price in IDR minor units; defaults to the item purchase price'),
	/** Overrides the item specification printed on the PO. */
	specification: optionalText(4000).describe('Overrides the item specification printed on the order'),
	/** The approved purchase request line this line orders (PR → PO). */
	purchaseRequestItemId: z
		.uuid()
		.nullish()
		.transform((value) => value ?? null)
		.describe('Approved purchase request line this line orders; each request line can be on one live order only'),
});

export const purchaseOrderBodySchema = z.object({
	supplierCompanyId: z.uuid().describe('Active supplier company'),
	supplierPicId: z.uuid().nullish().describe('Contact person; must belong to the supplier company'),
	category: z.enum(PURCHASE_CATEGORIES).describe('Purchase category, printed in the PO number'),
	subject: z.string().trim().min(1).max(200).describe('What is being ordered'),
	/** Defaults to today (Jakarta). */
	orderDate: businessDate.nullish().describe('Order date, `YYYY-MM-DD`; defaults to today (Asia/Jakarta). The PO number is built from it'),
	expectedDeliveryDate: businessDate.nullish().describe('Expected delivery date, `YYYY-MM-DD`'),
	supplierQuoteRef: optionalText(100).describe('Supplier quotation reference'),
	supplierQuoteDate: businessDate.nullish().describe('Date of the supplier quotation, `YYYY-MM-DD`'),
	projectName: optionalText(200).describe('Free-text project name'),
	/** ERP-0146: the project the order is bought for (budget commitment). */
	projectId: z
		.uuid()
		.nullish()
		.transform((v) => v ?? null)
		.describe('Project the order is bought for; approval checks its budget'),
	buyerPicName: optionalText(120).describe('Buyer contact printed on the order'),
	vatMode: z.enum(PO_VAT_MODES).describe('`none`, `included` (prices contain VAT) or `added` (VAT on top)'),
	/** Basis points; defaults to 11% when VAT applies. */
	vatRateBps: z.number().int().min(0).max(10_000).nullish().describe('VAT rate in basis points; defaults to 1100 (11%) when VAT applies'),
	paymentTerms: optionalText(500).describe('Payment terms line'),
	/** One term per line; `{{placeholders}}` are resolved when printed (ERP-0165). */
	terms: optionalText(8000).describe('One term per line; known `{{placeholders}}` are resolved when printed, unknown ones are refused'),
	notes: optionalText(4000).describe('Notes; known `{{placeholders}}` only'),
	/** ERP-0165: the letterhead (kop surat) it prints with; null uses the default. */
	letterheadId: z
		.uuid()
		.nullish()
		.transform((v) => v ?? null)
		.describe('Letterhead the order prints with; omit to use the default'),
	lines: z.array(purchaseOrderLineSchema).min(1).max(200).describe('1 to 200 lines'),
});

export const purchaseOrderDecisionSchema = z
	.object({
		decision: z.enum(['approve', 'reject']).describe('`approve` numbers the order; `reject` sends it back to draft'),
		reason: z.string().trim().max(1000).optional().describe('Required when rejecting'),
	})
	.refine((value) => value.decision === 'approve' || (value.reason?.length ?? 0) > 0, {
		message: 'A reason is required when rejecting',
		path: ['reason'],
	});

export const purchaseOrderCancelSchema = z.object({ reason: z.string().trim().min(1).max(1000).describe('Why the order is cancelled') });

/** B-32: closing a short-delivered order needs a reason, like a cancellation. */
export const purchaseOrderCloseSchema = z.object({
	reason: z.string().trim().min(1).max(1000).describe('Why the rest of the order is no longer expected'),
});

/** FU6: `?itemIds=a,b` - the catalog items whose last purchase price the form needs (max 100). */
export const lastPurchasePricesQuerySchema = z.object({
	itemIds: z
		.string()
		.trim()
		.min(1)
		.transform((value) => [...new Set(value.split(',').map((id) => id.trim()).filter(Boolean))])
		.pipe(z.array(z.uuid()).min(1).max(100))
		.describe('Comma-separated catalog item ids, 1 to 100 (duplicates are ignored)'),
});

/** Server-side sort of the list endpoint (whitelisted columns, id tie-breaker). */
const purchaseOrderSortSchema = z.enum(['code', 'status', 'orderDate', 'expectedDeliveryDate', 'createdAt']).default('createdAt');
const purchaseOrderOrderSchema = z.enum(['asc', 'desc']).default('desc');

export const purchaseOrderListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	search: z.string().trim().max(100).optional().describe('Matches PO number, subject, supplier quote reference or supplier name'),
	status: z.enum(PURCHASE_ORDER_STATUSES).optional().describe('Only orders in this status'),
	supplierCompanyId: z.uuid().optional().describe('Only orders of this supplier company'),
	sort: purchaseOrderSortSchema.describe('Sort column'),
	order: purchaseOrderOrderSchema.describe('Sort direction'),
});

export type TPurchaseOrderBody = z.output<typeof purchaseOrderBodySchema>;
export type TPurchaseOrderDecision = z.output<typeof purchaseOrderDecisionSchema>;
export type TPurchaseOrderListQuery = z.output<typeof purchaseOrderListQuerySchema>;
