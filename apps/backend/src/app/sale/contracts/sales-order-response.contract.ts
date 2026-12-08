import { z } from 'zod';
import { FULFILLMENT_STATUSES, ORDER_STATUSES } from '@drizzle/schemas/sale.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import {
	customerSnapshotSchema,
	paymentScheduleSchema,
	personSchema,
	projectBadgeSchema,
	projectColumnsShape,
	rowTimestampsShape,
	statusHistoryShape,
} from './sale-response.contract';

/** `data` of the sales order list and write routes: one row of `sale.orders`. */
export const salesOrderSchema = z
	.object({
		id: docId('Sales order id'),
		code: z.string().describe('Order number, e.g. `SO/IMS/2026/0001`'),
		quotationId: docId('The SPH this order was made from'),
		quotationCode: z.string().describe('Number of that SPH'),
		customerId: z.string().nullable(),
		companyId: z.string().nullable(),
		leadId: z.string().nullable(),
		customerSnapshot: customerSnapshotSchema,
		...projectColumnsShape,
		projectId: z.string().nullable().describe('The project the order belongs to: created with it, or joined (renewal or add-on)'),
		customerPoNumber: z.string().nullable().describe('Purchase order number of the customer'),
		title: z.string(),
		attention: z.string().nullable(),
		status: z.enum(ORDER_STATUSES).describe('`confirmed → in_progress` (first shipment) `→ delivered → completed`, or `cancelled`'),
		orderDate: docDate(),
		deliveryDate: docDate('Promised delivery date').nullable(),
		paymentTerms: z.string().nullable(),
		paymentSchedule: paymentScheduleSchema.nullable(),
		guarantee: z.string().nullable(),
		vatEnabled: z.boolean(),
		vatRateBps: z.number().int().describe('VAT rate in basis points (1100 = 11%)'),
		subtotal: docMoney(),
		discountTotal: docMoney(),
		taxTotal: docMoney(),
		grandTotal: docMoney('Total including VAT'),
		currencyCode: z.string().describe('Always `IDR`'),
		salesPersonUserId: docUserId('Salesperson of the SPH; sees the order without `sales_order:approve`').nullable(),
		notes: z.string().nullable(),
		createdBy: docUserId().nullable(),
		cancelledBy: docUserId().nullable(),
		cancelledAt: docTimestamp().nullable(),
		cancellationReason: z.string().nullable(),
		...rowTimestampsShape,
	})
	.describe('A sales order')
	.meta({ id: 'SalesOrder' });

/** `data` of `POST /sales/orders` (BE-3-6): the order and the project it created or joined. */
export const salesOrderCreatedSchema = salesOrderSchema
	.extend({
		project: projectBadgeSchema.describe('The project the order created or joined'),
		projectCreated: z.boolean().describe('True when the order created a new project; false when it joined the project its SPH named'),
	})
	.describe('A new sales order with its project')
	.meta({ id: 'SalesOrderCreated' });

/** One line of a sales order. */
export const salesOrderItemSchema = z
	.object({
		id: docId('Line id'),
		orderId: docId(),
		quotationItemId: z.string().nullable().describe('The SPH line this was copied from'),
		itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036); null for a line without a catalog item'),
		itemId: z.string().nullable().describe('Catalog item id of `itemType`; null for a line without a catalog item'),
		sku: z.string().nullable(),
		name: z.string(),
		specification: z.string().nullable(),
		sectionTitle: z
			.string()
			.nullable()
			.describe('Title of the SPH section the line was copied from (empty for an untitled section; null on orders created before ERP-0329)'),
		note: z.string().nullable().describe('Detail/note copied from the SPH line'),
		unit: z.string(),
		quantity: z.string().describe('Decimal string with up to three decimals'),
		unitPrice: docMoney(),
		discountAmount: docMoney(),
		lineTotal: docMoney(),
		quantityDelivered: z.string().describe('Quantity already allocated to delivery notes (decimal string)'),
		fulfillmentStatus: z.enum(FULFILLMENT_STATUSES),
		sortOrder: z.number().int(),
		...rowTimestampsShape,
	})
	.describe('A sales order line')
	.meta({ id: 'SalesOrderLine' });

/** `data` of `GET /sales/orders/:id`. */
export const salesOrderDetailSchema = salesOrderSchema
	.extend({
		items: z.array(salesOrderItemSchema),
		history: z.array(z.object({ orderId: docId(), ...statusHistoryShape })).describe('Status changes, oldest first'),
		salesPerson: personSchema.nullable(),
		project: projectBadgeSchema.nullable().describe('The project the order belongs to'),
	})
	.describe('A sales order with its lines and status history')
	.meta({ id: 'SalesOrderDetail' });
