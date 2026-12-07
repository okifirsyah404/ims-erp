import { z } from 'zod';
import { DELIVERY_NOTE_STATUSES, ORDER_STATUSES } from '@drizzle/schemas/sale.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { projectBadgeSchema, rowTimestampsShape } from './sale-response.contract';

/** One delivery note (surat jalan) as listed: the `sale.delivery_notes` row with its order and customer. */
export const deliveryNoteRowSchema = z
	.object({
		id: docId('Delivery note id'),
		code: z.string().describe('Document number (`SJ`), minted when the note is prepared'),
		orderId: docId('Sales order being delivered'),
		warehouseId: z.string().nullable().describe('Warehouse the goods ship from'),
		binId: z.string().nullable().describe('Storage inside the warehouse'),
		status: z.enum(DELIVERY_NOTE_STATUSES).describe('`prepared → shipped → delivered`; a prepared note can be `cancelled`'),
		deliveryDate: docDate(),
		projectName: z.string().nullable(),
		projectLocation: z.string().nullable(),
		recipientName: z.string(),
		recipientAddress: z.string().nullable(),
		recipientPic: z.string().nullable().describe('Person in charge at the recipient'),
		recipientContact: z.string().nullable(),
		driverName: z.string().nullable(),
		vehicleNumber: z.string().nullable(),
		notes: z.string().nullable(),
		shippedAt: docTimestamp('When stock was issued').nullable(),
		shippedBy: docUserId().nullable(),
		receivedAt: docTimestamp('When the recipient received the goods').nullable(),
		receiverName: z.string().nullable().describe('Who signed for the goods'),
		cancelledAt: docTimestamp().nullable(),
		cancelledBy: docUserId().nullable(),
		cancellationReason: z.string().nullable(),
		createdBy: docUserId().nullable(),
		...rowTimestampsShape,
		orderCode: z.string().describe('Number of the sales order'),
		customerId: z.string().nullable(),
		customerName: z.string().describe('Customer name from the order snapshot'),
	})
	.describe('A delivery note')
	.meta({ id: 'SalesDeliveryNote' });

/** One line of a delivery note. */
export const deliveryNoteItemSchema = z
	.object({
		id: docId('Line id'),
		deliveryNoteId: docId(),
		orderItemId: docId('Order line being delivered'),
		itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036); null for a line without a catalog item'),
		itemId: z.string().nullable().describe('Catalog item id of `itemType`; null for a line without a catalog item'),
		sku: z.string().nullable(),
		name: z.string(),
		unit: z.string(),
		quantity: z.string().describe('Decimal string with up to three decimals'),
		unitPrice: docMoney('Selling price of the order line'),
		unitCost: docMoney('Moving-average cost at shipment (COGS); null before shipping, and hidden (null) without `product:read_cost`').nullable(),
		serialNumbers: z.array(z.string()).nullable().describe('One serial number per unit of a serialized item'),
		remarks: z.string().nullable(),
		movementId: z.string().nullable().describe('Inventory issue movement created when the note shipped'),
		sortOrder: z.number().int(),
		...rowTimestampsShape,
	})
	.describe('A delivery note line')
	.meta({ id: 'SalesDeliveryNoteLine' });

/** `data` of the delivery note detail and action routes. */
export const deliveryNoteDetailSchema = deliveryNoteRowSchema
	.extend({
		items: z.array(deliveryNoteItemSchema),
		warehouse: z.object({ code: z.string(), name: z.string() }).nullable().describe('The warehouse goods ship from'),
		bin: z.object({ code: z.string(), name: z.string().nullable() }).nullable().describe('The storage inside it'),
		project: projectBadgeSchema.nullable().describe('The project of the order (created with it or joined)'),
	})
	.describe('A delivery note with its lines')
	.meta({ id: 'SalesDeliveryNoteDetail' });

/** `data` rows of `GET /sales/delivery-notes/warehouses`. */
export const shippingWarehouseSchema = z
	.object({
		id: docId(),
		code: z.string(),
		name: z.string(),
		storages: z.array(z.object({ id: docId(), code: z.string(), name: z.string().nullable() })).describe('Active storages of the warehouse'),
	})
	.describe('A warehouse goods can be shipped from');

/** `data` rows of `GET /sales/delivery-notes/deliverable-orders`. */
export const deliverableOrderSchema = z
	.object({
		id: docId('Sales order id'),
		code: z.string(),
		title: z.string(),
		status: z.enum(ORDER_STATUSES),
		orderDate: docDate(),
		attention: z.string().nullable(),
		customerName: z.string(),
		customerAddress: z.string().nullable().describe('Address line and postal code from the order snapshot'),
		customerContact: z.string().nullable().describe('Phone and email, joined with " / "'),
		items: z.array(
			z.object({
				id: docId('Order line id'),
				itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`); null for a line without a catalog item'),
				itemId: z.string().nullable().describe('Catalog item id of `itemType`; null for a line without a catalog item'),
				sku: z.string().nullable(),
				name: z.string(),
				unit: z.string(),
				quantity: z.string().describe('Ordered quantity'),
				quantityDelivered: z.string().describe('Already allocated to delivery notes'),
				unitPrice: docMoney(),
				openQuantity: z.string().describe('Still to deliver (`quantity − quantityDelivered`, three decimals)'),
				isSerialized: z.boolean().describe('The delivery line must list one serial number per unit'),
				isStockTracked: z.boolean().describe('Shipping issues stock for this item'),
			}),
		),
	})
	.describe('A sales order with something left to deliver');
