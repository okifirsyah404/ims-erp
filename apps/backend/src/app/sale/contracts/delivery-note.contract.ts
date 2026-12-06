import { z } from 'zod';
import { quantityToMilli } from '@utils/money.util';

/**
 * Request schemas for delivery notes (`/delivery-notes`, ADR-0011 step 5a).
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

export const deliveryNoteLineSchema = z.object({
	orderItemId: z.uuid().describe('The sales order line to deliver'),
	quantity: quantity.describe('Above 0, at most three decimals; not more than what is still open on the order line'),
	/** One per unit for serialized items. */
	serialNumbers: z
		.array(z.string().trim().min(1).max(100))
		.max(10_000)
		.nullish()
		.describe('One unique serial number per unit, required for a serialized item and in stock in the warehouse'),
	remarks: optionalText(500).describe('Remark printed on the line'),
});

export const createDeliveryNoteSchema = z.object({
	orderId: z.uuid().describe('A confirmed or in-progress sales order'),
	warehouseId: z.uuid().describe('Warehouse the goods ship from'),
	binId: z.uuid().nullish().describe('Active storage inside that warehouse'),
	/** Defaults to today (Jakarta). */
	deliveryDate: z.iso.date().nullish().describe('Delivery date (`YYYY-MM-DD`); defaults to today (Asia/Jakarta)'),
	projectName: optionalText(300).describe('Defaults to the order title'),
	projectLocation: optionalText(300).describe('Delivery site'),
	/** Defaults to the order's customer. */
	recipientName: optionalText(300).describe('Defaults to the order’s customer name'),
	recipientAddress: optionalText(1000).describe('Defaults to the customer’s address'),
	recipientPic: optionalText(200).describe('Person in charge at the recipient; defaults to the order’s attention person'),
	recipientContact: optionalText(200).describe('Defaults to the customer’s phone and email'),
	driverName: optionalText(200).describe('Driver printed on the note'),
	vehicleNumber: optionalText(32).describe('Vehicle plate number'),
	notes: optionalText(2000).describe('Notes printed on the note'),
	lines: z.array(deliveryNoteLineSchema).min(1).max(200).describe('1–200 lines, each against a line of the order'),
});

export const deliverDeliveryNoteSchema = z.object({
	receiverName: z.string().trim().min(1).max(200).describe('Who received the goods'),
	/** Defaults to now. */
	receivedAt: z.coerce.date().nullish().describe('ISO 8601 time of receipt; defaults to now'),
});

export const cancelDeliveryNoteSchema = z.object({ reason: z.string().trim().min(1).max(1000).describe('Why the note is cancelled') });

/** Server-side sort of the list endpoint (whitelisted columns, id tie-breaker). */
const deliveryNoteSortSchema = z
	.enum(['code', 'status', 'deliveryDate', 'createdAt'])
	.default('createdAt');
const deliveryNoteOrderSchema = z.enum(['asc', 'desc']).default('desc');

export const deliveryNoteListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1–100'),
	search: z.string().trim().max(100).optional().describe('Matches note code, recipient, project name or order code'),
	orderId: z.uuid().optional().describe('Only notes of this sales order'),
	status: z.enum(['prepared', 'shipped', 'delivered', 'cancelled']).optional().describe('Only notes in this status'),
	sort: deliveryNoteSortSchema.describe('Sort column'),
	order: deliveryNoteOrderSchema.describe('Sort direction'),
});

/** `:id` of a delivery note. */
export const deliveryNoteIdParamSchema = z.object({ id: z.uuid().describe('Delivery note id') });

/** `GET /sales/delivery-notes/deliverable-orders`. */
export const deliverableOrdersQuerySchema = z.object({
	search: z.string().trim().max(100).optional().describe('Matches order code, quotation code, title, customer PO number or customer name'),
});

/** `GET /sales/delivery-notes/serials`. */
export const inStockSerialsQuerySchema = z.object({
	itemType: z.enum(['product', 'component']).describe('Catalog of the item (ERP-0295): `product` or `component`; a material has no units'),
	itemId: z.uuid().describe('Product model or component model id'),
	warehouseId: z.uuid().describe('Warehouse to look in'),
});

export type TCreateDeliveryNote = z.output<typeof createDeliveryNoteSchema>;
export type TDeliverDeliveryNote = z.output<typeof deliverDeliveryNoteSchema>;
export type TDeliveryNoteListQuery = z.output<typeof deliveryNoteListQuerySchema>;
