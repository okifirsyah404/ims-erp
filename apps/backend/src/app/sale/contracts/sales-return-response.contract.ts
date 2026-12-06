import { z } from 'zod';
import { RETURN_CONDITIONS, RETURN_STATUSES } from '@drizzle/schemas/sale.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { rowTimestampsShape } from './sale-response.contract';

/** `data` of the sales return write routes: one row of `sale.returns`. */
export const salesReturnSchema = z
	.object({
		id: docId('Sales return id'),
		code: z.string().nullable().describe('Return number (`RTJ`), minted on approval; null while draft or submitted'),
		deliveryNoteId: docId('Shipped delivery note the goods come back from'),
		orderId: docId('Sales order of that delivery note'),
		customerId: z.string().nullable(),
		warehouseId: z.string().nullable().describe('Warehouse that receives the goods'),
		status: z.enum(RETURN_STATUSES).describe('`draft → submitted → approved → received`; a rejection returns to `draft`; `cancelled` until received'),
		returnDate: docDate(),
		reason: z.string(),
		notes: z.string().nullable(),
		totalAmount: docMoney('Value of the returned lines at selling price'),
		currencyCode: z.string().describe('Always `IDR`'),
		rejectionReason: z.string().nullable().describe('Why the approver sent it back to draft'),
		createdBy: docUserId().nullable(),
		submittedBy: docUserId().nullable(),
		submittedAt: docTimestamp().nullable(),
		approvedBy: docUserId().nullable(),
		approvedAt: docTimestamp().nullable(),
		receivedBy: docUserId().nullable(),
		receivedAt: docTimestamp().nullable(),
		cancelledBy: docUserId().nullable(),
		cancelledAt: docTimestamp().nullable(),
		cancelledReason: z.string().nullable(),
		...rowTimestampsShape,
	})
	.describe('A sales return')
	.meta({ id: 'SalesReturn' });

/** `data` rows of `GET /sales/returns` and the base of the detail: the return with its delivery note, order and customer. */
export const salesReturnRowSchema = salesReturnSchema
	.extend({
		deliveryNoteCode: z.string(),
		orderCode: z.string(),
		customerName: z.string(),
	})
	.describe('A sales return as listed')
	.meta({ id: 'SalesReturnRow' });

/** One line of a sales return. */
export const salesReturnItemSchema = z
	.object({
		id: docId('Line id'),
		returnId: docId(),
		deliveryNoteItemId: docId('Delivery line the goods come back from'),
		orderItemId: docId(),
		productId: z.string().nullable(),
		itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036, backfilled from `productId`); null for a line without a catalog item'),
		itemId: z.string().nullable().describe('Catalog item id of `itemType` (same id as `productId` until the cut-over); null for a line without a catalog item'),
		sku: z.string().nullable(),
		name: z.string(),
		unit: z.string(),
		quantity: z.string().describe('Decimal string with up to three decimals'),
		unitPrice: docMoney(),
		unitCost: docMoney('Delivery cost booked back into stock; 0 without `product:read_cost`'),
		lineTotal: docMoney(),
		serialNumbers: z.array(z.string()).nullable().describe('Serial numbers of a serialized item'),
		condition: z.enum(RETURN_CONDITIONS).nullable().describe('Set when the line is received: `good` goes back to stock, `damaged` as damaged stock'),
		binId: z.string().nullable().describe('Storage the line was received into'),
		movementId: z.string().nullable().describe('Inventory `return_in` movement created on receipt'),
		sortOrder: z.number().int(),
		...rowTimestampsShape,
	})
	.describe('A sales return line')
	.meta({ id: 'SalesReturnLine' });

/** `data` of `GET /sales/returns/:id`. */
export const salesReturnDetailSchema = salesReturnRowSchema
	.extend({
		items: z.array(salesReturnItemSchema),
		warehouse: z
			.object({
				code: z.string(),
				name: z.string(),
				storages: z.array(z.object({ id: docId(), code: z.string(), name: z.string().nullable() })).describe('Active storages to receive into'),
			})
			.nullable(),
	})
	.describe('A sales return with its lines')
	.meta({ id: 'SalesReturnDetail' });

/** `data` rows of `GET /sales/returns/returnable-deliveries`. */
export const returnableDeliverySchema = z
	.object({
		id: docId('Delivery note id'),
		code: z.string(),
		deliveryDate: docDate(),
		orderId: docId(),
		orderCode: z.string(),
		customerName: z.string(),
		warehouseId: z.string().nullable(),
		items: z.array(
			z.object({
				id: docId('Delivery line id'),
				productId: z.string().nullable(),
				sku: z.string().nullable(),
				name: z.string(),
				unit: z.string(),
				quantity: z.string().describe('Quantity delivered'),
				returnableQuantity: z.string().describe('Still returnable: delivered minus what live returns already take'),
				serialNumbers: z.array(z.string()).describe('Serials still with the customer and not on another return'),
				isSerialized: z.boolean(),
			}),
		),
	})
	.describe('A shipped delivery note with goods that can still come back');
