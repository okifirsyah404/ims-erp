import { z } from 'zod';
import { RECEIPT_METHODS, RECEIPT_STATUSES, INVOICE_STATUSES, INVOICE_TYPES } from '@drizzle/schemas/sale.schema';
import { docDate, docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { salesOrderItemSchema } from './sales-order-response.contract';
import { customerSnapshotSchema, projectBadgeSchema, rowTimestampsShape } from './sale-response.contract';

/** `data` of the invoice write routes: one row of `sale.invoices`. */
export const invoiceSchema = z
	.object({
		id: docId('Invoice id'),
		organizationId: z.string().nullable().describe('Owning organization'),
		code: z.string().nullable().describe('Invoice number (`INV-<YYYYMM>-<#5>`), minted when the draft is created'),
		invoiceType: docEnum(INVOICE_TYPES),
		termKind: docEnum(['down_payment', 'installment', 'settlement'], 'Which billing term of the order this invoice is; null for a free invoice').nullable(),
		customerId: z.string().nullable(),
		companyId: z.string().nullable(),
		customerSnapshot: customerSnapshotSchema.nullable().describe('Customer data frozen onto the invoice'),
		orderId: z.string().nullable().describe('Sales order being billed; null for a free invoice'),
		ticketId: z.string().nullable().describe('Paid service ticket this invoice bills'),
		projectId: z.string().nullable().describe('Project of the order, stamped when the invoice is issued'),
		orderCode: z.string().nullable(),
		quotationCode: z.string().nullable(),
		title: z.string().nullable(),
		description: z.string().nullable().describe('Term description, e.g. "DP 30%"'),
		percentageBps: z.number().int().nullable().describe('Share of the order tax base this term bills, in basis points'),
		paymentTermId: z.string().nullable(),
		issueDate: docDate().nullable(),
		dueDate: docDate('Payment due date; required to issue').nullable(),
		vatEnabled: z.boolean(),
		vatRateBps: z.number().int().describe('VAT rate in basis points (1100 = 11%)'),
		subtotal: docMoney(),
		discountTotal: docMoney(),
		taxTotal: docMoney(),
		grandTotal: docMoney('Total including VAT'),
		paidTotal: docMoney('Receipts applied so far'),
		outstandingTotal: docMoney('What is still owed; 0 for a draft and for a void invoice'),
		currencyCode: z.string().describe('Always `IDR`'),
		status: docEnum(INVOICE_STATUSES, '`draft → issued → partially_paid → paid`, or `void` / `cancelled`. "Overdue" is not a status: it is `issued`/`partially_paid` past `dueDate`'),
		terms: z.string().nullable(),
		notes: z.string().nullable(),
		createdBy: docUserId().nullable(),
		issuedBy: docUserId().nullable(),
		issuedAt: docTimestamp().nullable(),
		approvedBy: docUserId().nullable(),
		approvedAt: docTimestamp().nullable(),
		voidedBy: docUserId().nullable(),
		voidedAt: docTimestamp().nullable(),
		voidReason: z.string().nullable(),
		...rowTimestampsShape,
	})
	.describe('A sales invoice')
	.meta({ id: 'SalesInvoice' });

/** One line of an invoice. */
export const invoiceItemSchema = z
	.object({
		id: docId('Line id'),
		organizationId: z.string().nullable(),
		invoiceId: docId(),
		itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036); null for a line without a catalog item'),
		itemId: z.string().nullable().describe('Catalog item id of `itemType`; null for a line without a catalog item'),
		description: z.string().nullable(),
		quantity: z.string().describe('Decimal string with up to four decimals'),
		unitPrice: docMoney(),
		discountAmount: docMoney(),
		taxAmount: docMoney('VAT of the line'),
		lineTotal: docMoney('`quantity × unitPrice − discountAmount + taxAmount`'),
		sortOrder: z.number().int(),
		currencyCode: z.string(),
		servicePeriodStart: docDate('Start of the service period of a maintenance/subscription line; its revenue is deferred').nullable(),
		servicePeriodEnd: docDate().nullable(),
		...rowTimestampsShape,
	})
	.describe('An invoice line')
	.meta({ id: 'SalesInvoiceLine' });

/** `data` of the receipt write routes: one row of `sale.receipts` (kwitansi). */
export const receiptSchema = z
	.object({
		id: docId('Receipt id'),
		organizationId: z.string().nullable(),
		code: z.string().describe('Receipt number (`KW-…`)'),
		invoiceId: docId('Invoice the money was received for'),
		paymentId: z.string().nullable().describe('Payment (payment module) that created this receipt, for an online checkout'),
		receivedDate: docDate().nullable(),
		amount: docMoney('Money received'),
		withholdingAmount: docMoney('PPh 23 the customer withheld; `amount + withholdingAmount` settles the invoice'),
		withholdingTaxId: z.string().nullable().describe('PPh 23 rate row in force, stamped when something was withheld'),
		withholdingSlipNumber: z.string().nullable().describe('Customer’s bukti potong number'),
		currencyCode: z.string(),
		method: docEnum(RECEIPT_METHODS),
		reference: z.string().nullable().describe('Bank or cheque reference'),
		notes: z.string().nullable(),
		status: docEnum(RECEIPT_STATUSES, 'A recorded receipt is `posted`; reversing it makes it `reversed`'),
		receivedBy: docUserId().nullable(),
		postedAt: docTimestamp().nullable(),
		reversedBy: docUserId().nullable(),
		reversedAt: docTimestamp().nullable(),
		reversalReason: z.string().nullable(),
		...rowTimestampsShape,
	})
	.describe('A receipt (kwitansi)')
	.meta({ id: 'SalesReceipt' });

/** `data` rows of `GET /sales/receipts`: the receipt with its invoice and customer. */
export const receiptRowSchema = receiptSchema
	.extend({
		invoiceCode: z.string().nullable(),
		customerName: z.string(),
	})
	.describe('A receipt as listed')
	.meta({ id: 'SalesReceiptRow' });

/** A receipt as the invoice page shows it. */
export const receiptViewSchema = receiptSchema
	.pick({
		id: true,
		code: true,
		receivedDate: true,
		amount: true,
		withholdingAmount: true,
		withholdingSlipNumber: true,
		method: true,
		reference: true,
		notes: true,
		status: true,
		reversalReason: true,
		invoiceId: true,
	})
	.describe('A receipt of the invoice')
	.meta({ id: 'SalesReceiptView' });

/** One printed term of the order's payment schedule. */
export const scheduleRowSchema = z
	.object({
		id: docId('Invoice id of the term'),
		code: z.string().nullable(),
		description: z.string().nullable(),
		percentageBps: z.number().int().nullable(),
		grandTotal: docMoney(),
		status: z.string().describe('Invoice status of the term'),
		payments: z.array(
			z.object({
				receivedDate: docDate().nullable(),
				method: docEnum(RECEIPT_METHODS),
				amount: docMoney(),
			}),
		),
	})
	.describe('One billing term of the order and its posted payments')
	.meta({ id: 'SalesInvoiceScheduleRow' });

/** `data` of `GET /sales/invoices/:id`: the invoice page and print. */
export const invoiceDetailSchema = invoiceSchema
	.extend({
		receipts: z.array(receiptViewSchema).describe('Receipts of the invoice, oldest first'),
		project: projectBadgeSchema.nullable().describe('The project of the invoice (stamped at issue) or of its order'),
		order: z
			.object({
				id: docId(),
				code: z.string(),
				customerPoNumber: z.string().nullable(),
				attention: z.string().nullable(),
				paymentTerms: z.string().nullable(),
				subtotal: docMoney(),
				discountTotal: docMoney(),
				taxTotal: docMoney(),
				grandTotal: docMoney(),
				items: z.array(salesOrderItemSchema),
				schedule: z.array(scheduleRowSchema).describe('Issued terms of the order, with their posted payments'),
			})
			.nullable()
			.describe('The billed sales order; null for a free invoice'),
		items: z.array(invoiceItemSchema),
	})
	.describe('An invoice with its lines, receipts, order and billing schedule')
	.meta({ id: 'SalesInvoiceDetail' });

/** `data` of `GET /sales/invoices/orders/:orderId/summary`. */
export const billingSummarySchema = z
	.object({
		orderId: docId(),
		orderCode: z.string(),
		grandTotal: docMoney('Order total including VAT'),
		taxBase: docMoney('Order total before VAT, after discount'),
		invoiced: docMoney('Total of the live (not void/cancelled) invoices'),
		paid: docMoney('Receipts applied to them'),
		remainingToInvoice: docMoney('What the order still lets you bill'),
		outstanding: docMoney('Still owed on issued invoices'),
		nextTerm: z
			.object({
				index: z.number().int().describe('Position in the schedule, 0-based'),
				label: z.string(),
				percentBps: z.number().int(),
				last: z.boolean().describe('The last term bills the exact remainder'),
				description: z.string().describe('Invoice description, e.g. "DP 30%"'),
			})
			.nullable()
			.describe('The next planned term; null when none is left or the order is cancelled'),
		invoices: z.array(invoiceSchema).describe('Every invoice of the order, oldest first, voided ones included'),
	})
	.describe('An order’s billing state');

/** `data` of `GET /sales/invoices/summary`. */
export const invoiceSummarySchema = z
	.object({
		from: docDate(),
		to: docDate(),
		groupBy: z.enum(['month', 'day']),
		totalInvoiced: docMoney('Sum of the invoiced totals over the window'),
		invoiceCount: z.number().int(),
		buckets: z
			.array(
				z.object({
					period: z.string().describe('`YYYY-MM` (month) or `YYYY-MM-DD` (day)'),
					invoiced: docMoney(),
					count: z.number().int(),
				}),
			)
			.describe('One entry per period of the window, zero-filled, oldest first'),
	})
	.describe('Invoiced totals per period');

/** `data` of `GET /sales/invoices/customer-balance`. */
export const customerBalanceSchema = z
	.object({
		customerId: docId(),
		outstanding: docMoney('Sum of `outstandingTotal` of the customer’s open invoices'),
		overdue: docMoney('The part past its due date (Asia/Jakarta)'),
		openInvoices: z.number().int().describe('How many invoices are still open'),
	})
	.describe('What a customer still owes');

/** `data` of `GET /sales/invoices/by-ticket/:ticketId`. */
export const ticketBillingSchema = z
	.object({
		invoice: z.object({ id: docId(), code: z.string().nullable(), status: z.string() }).nullable().describe('The live invoice billing the ticket'),
		quotation: z.object({ id: docId(), code: z.string(), status: z.string() }).nullable().describe('The live quotation billing the ticket'),
	})
	.describe('The live documents billing a service ticket');

/** `data` rows of `GET /sales/invoices/customer-options`. */
export const customerOptionSchema = z
	.object({ id: docId(), code: z.string(), name: z.string() })
	.describe('An active customer');
