import { z } from 'zod';
import { ORDER_STATUSES } from '@drizzle/schemas/sale.schema';

/**
 * Request schemas for the sales order endpoints (`/sales/orders`, ADR-0011
 * step 3d). Business dates are Jakarta `YYYY-MM-DD` strings.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

export const createSalesOrderSchema = z.object({
	quotationId: z.uuid().describe('The approved or sent quotation to turn into an order'),
	customerPoNumber: optionalText(100).describe('Purchase order number of the customer'),
	/** Defaults to today (Jakarta). */
	orderDate: z.iso.date().nullish().describe('Order date (`YYYY-MM-DD`); defaults to today (Asia/Jakarta)'),
	deliveryDate: z.iso.date().nullish().describe('Promised delivery date (`YYYY-MM-DD`)'),
	notes: optionalText(4000).describe('Internal notes'),
});

export const cancelSalesOrderSchema = z.object({
	reason: z.string().trim().min(1).max(1000).describe('Why the order is cancelled'),
});

/** Server-side sort of the list endpoint (whitelisted columns, id tie-breaker). */
const salesOrderSortSchema = z
	.enum(['code', 'status', 'orderDate', 'deliveryDate', 'createdAt'])
	.default('createdAt');
const salesOrderOrderSchema = z.enum(['asc', 'desc']).default('desc');

export const salesOrderListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1–100'),
	search: z.string().trim().max(100).optional().describe('Matches order code, quotation code, title, customer PO number or customer name'),
	status: z.enum(ORDER_STATUSES).optional().describe('Only orders in this status'),
	customerId: z.uuid().optional().describe('Only orders of this customer'),
	sort: salesOrderSortSchema.describe('Sort column'),
	order: salesOrderOrderSchema.describe('Sort direction'),
});

export const salesOrderIdParamSchema = z.object({ id: z.uuid().describe('Sales order id') });

export type TCreateSalesOrderRequest = z.output<typeof createSalesOrderSchema>;
export type TSalesOrderListQuery = z.output<typeof salesOrderListQuerySchema>;
