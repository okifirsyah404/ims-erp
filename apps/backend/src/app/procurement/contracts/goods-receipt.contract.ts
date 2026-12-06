import { z } from 'zod';
import { quantityToMilli } from '@utils/money.util';

/**
 * Request schemas for goods receipts (`/goods-receipts`, ADR-0011 step 4b).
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

export const goodsReceiptLineSchema = z.object({
	purchaseOrderItemId: z.uuid().describe('Line of the purchase order being received (`items[].id` of `receivable-orders`)'),
	quantity: quantity.describe('Quantity received, above 0 with at most three decimals; not more than is still open on the line'),
	/** One per unit for serialized items. */
	serialNumbers: z
		.array(z.string().trim().min(1).max(100))
		.max(10_000)
		.nullish()
		.describe('Serial numbers, exactly one per unit and all different; required for a serialized item, ignored otherwise'),
	supplierWarrantyExpiresOn: z.iso
		.date()
		.nullish()
		.describe('ERP-0295: supplier warranty end, `YYYY-MM-DD`, stored on every unit the line creates; omit when the supplier gives none'),
});

export const createGoodsReceiptSchema = z.object({
	purchaseOrderId: z.uuid().describe('Purchase order received against: approved, sent or partially received'),
	warehouseId: z.uuid().describe('Warehouse the goods go into'),
	binId: z.uuid().nullish().describe('Active storage of that warehouse; omit to receive without a storage'),
	/** Defaults to today (Jakarta). */
	receiptDate: z.iso.date().nullish().describe('Date the goods arrived, `YYYY-MM-DD`; defaults to today (Asia/Jakarta)'),
	supplierDeliveryRef: optionalText(100).describe('Delivery note number of the supplier'),
	notes: optionalText(2000).describe('Notes'),
	lines: z.array(goodsReceiptLineSchema).min(1).max(200).describe('1 to 200 lines'),
});

/** Server-side sort of the list endpoint (whitelisted columns, id tie-breaker). */
const goodsReceiptSortSchema = z.enum(['code', 'receiptDate', 'createdAt']).default('createdAt');
const goodsReceiptOrderSchema = z.enum(['asc', 'desc']).default('desc');

export const goodsReceiptListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	search: z.string().trim().max(100).optional().describe('Matches receipt number, supplier delivery reference, PO number or supplier name'),
	purchaseOrderId: z.uuid().optional().describe('Only receipts of this purchase order'),
	sort: goodsReceiptSortSchema.describe('Sort column'),
	order: goodsReceiptOrderSchema.describe('Sort direction'),
});

/** Search box of the receivable orders picker. */
export const receivableOrdersQuerySchema = z.object({
	search: z.string().trim().max(100).optional().describe('Filters the purchase orders (PO number, subject, supplier quote reference or supplier name)'),
});

export type TCreateGoodsReceipt = z.output<typeof createGoodsReceiptSchema>;
export type TGoodsReceiptListQuery = z.output<typeof goodsReceiptListQuerySchema>;
