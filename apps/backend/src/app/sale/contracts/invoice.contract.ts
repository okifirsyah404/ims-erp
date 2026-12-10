import { z } from 'zod';
import { isoDate, minorAmount } from '@app/finance/contracts/ledger.contract';
import { RECEIPT_METHODS, RECEIPT_STATUSES } from '@drizzle/schemas/sale.schema';
import { catalogItemTypeSchema } from '@shared/catalog/catalog-item';

/* ----------------------------- invoices (F4) ----------------------------- */

export const invoiceItemSchema = z
	.object({
		itemType: catalogItemTypeSchema.nullish().transform((v) => v ?? null),
		itemId: z.uuid().nullish().transform((v) => v ?? null).describe('Catalog item of `itemType`; omit both for a free-text line'),
		description: z.string().nullish().transform((v) => v ?? null).describe('Line text'),
		quantity: z.number().nonnegative().max(1_000_000).describe('Quantity, 0–1,000,000'),
		unitPrice: minorAmount.describe('Price per unit in IDR minor units'),
		discountAmount: minorAmount.default(0).describe('Discount on the whole line, in IDR minor units'),
		taxAmount: minorAmount.default(0).describe('VAT of the line, in IDR minor units; recomputed server-side when the invoice states `vatEnabled`'),
		/** Service period of a maintenance/subscription line: revenue is deferred (ERP-0135). */
		servicePeriodStart: isoDate
			.nullish()
			.transform((v) => v ?? null)
			.describe('Start of the service period (`YYYY-MM-DD`) of a maintenance/subscription line; revenue is deferred over the period. Needs `servicePeriodEnd`'),
		servicePeriodEnd: isoDate
			.nullish()
			.transform((v) => v ?? null)
			.describe('End of the service period (`YYYY-MM-DD`); not before the start. Needs `servicePeriodStart`'),
	})
	.refine((item) => (item.itemType === null) === (item.itemId === null), {
		message: 'itemType and itemId go together',
		path: ['itemId'],
	})
	.refine((item) => (item.servicePeriodStart === null) === (item.servicePeriodEnd === null), {
		message: 'A service period needs both a start and an end date',
		path: ['servicePeriodEnd'],
	})
	.refine((item) => !item.servicePeriodStart || !item.servicePeriodEnd || item.servicePeriodEnd >= item.servicePeriodStart, {
		message: 'The service period cannot end before it starts',
		path: ['servicePeriodEnd'],
	});

export const invoiceCreateSchema = z.object({
	invoiceType: z.enum(['sales', 'proforma', 'recurring']).default('sales').describe('Invoice type'),
	customerId: z.string().uuid().nullish().transform((v) => v ?? null).describe('Active customer; required when there is no `orderId`'),
	orderId: z.string().uuid().nullish().transform((v) => v ?? null).describe('Sales order being billed; omit for a free invoice'),
	paymentTermId: z.string().uuid().nullish().transform((v) => v ?? null).describe('Payment term (finance module)'),
	issueDate: isoDate.nullish().transform((v) => v ?? null).describe('Issue date (`YYYY-MM-DD`); also sets the month of the invoice number'),
	dueDate: isoDate.nullish().transform((v) => v ?? null).describe('Due date (`YYYY-MM-DD`); not before the issue date, and required to issue'),
	currencyCode: z.string().length(3).default('IDR').describe('Currency code; IDR is the only currency'),
	notes: z.string().nullish().transform((v) => v ?? null).describe('Internal notes'),
	/** B-42: the invoice's heading (a free invoice has no order title). */
	title: z.string().trim().max(200).nullish().transform((v) => (v ? v : null)).describe('Invoice heading (a free invoice has no order title)'),
	/**
	 * B-42: when sent, the server computes every line's VAT from the rate
	 * (`false` = no VAT); absent keeps the lines' own tax amounts (legacy API).
	 */
	vatEnabled: z.boolean().optional().describe('When sent, the server computes every line’s VAT from the rate (`false` = no VAT); when absent the lines’ own `taxAmount` is kept'),
	/** Basis points (1100 = 11%); defaults to the standard rate. */
	vatRateBps: z.number().int().min(0).max(10_000).nullish().transform((v) => v ?? null).describe('VAT rate in basis points (1100 = 11%); defaults to the standard rate. Used with `vatEnabled`'),
	/** B-31: the paid service ticket this invoice bills (no order then). */
	ticketId: z.string().uuid().nullish().transform((v) => v ?? null).describe('Paid service ticket this invoice bills; the invoice then has no sales order'),
	items: z.array(invoiceItemSchema).min(1).max(500).describe('1–500 lines; totals are computed server-side'),
});

export const invoiceUpdateSchema = z
	.object({
		customerId: z.string().uuid().nullable().optional().describe('New customer'),
		paymentTermId: z.string().uuid().nullable().optional().describe('New payment term'),
		issueDate: isoDate.nullable().optional().describe('New issue date (`YYYY-MM-DD`)'),
		dueDate: isoDate.nullable().optional().describe('New due date (`YYYY-MM-DD`)'),
		notes: z.string().nullable().optional().describe('New notes'),
		items: z.array(invoiceItemSchema).min(1).max(500).optional().describe('Replaces every line (1–500) and recomputes the totals'),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: 'At least one field is required',
	});

/**
 * One billing term of a sales order (M02 web billing card, ADR-0011 step
 * 3d-2): the next planned term, a percentage of the order's tax base, an
 * amount incl. VAT, or whatever is left.
 */
export const termInputSchema = z.discriminatedUnion('mode', [
	z.object({ mode: z.literal('next') }).describe('The next planned term of the order’s payment schedule'),
	z
		.object({ mode: z.literal('percentage'), bps: z.number().int().min(1).max(10_000).describe('Share of the order tax base in basis points') })
		.describe('A percentage of the order tax base'),
	z
		.object({ mode: z.literal('amount'), total: minorAmount.refine((value) => value > 0).describe('Amount including VAT, in IDR minor units; above 0') })
		.describe('A fixed amount including VAT'),
	z.object({ mode: z.literal('remaining') }).describe('Everything not yet invoiced'),
]);

/** `POST /invoices` from the web: a draft for one term of an order. */
export const invoiceTermCreateSchema = z.object({
	orderId: z.string().uuid().describe('Sales order to bill; must not be cancelled'),
	term: termInputSchema.describe('Which term to bill'),
	description: z.string().trim().max(200).nullish().transform((v) => (v ? v : null)).describe('Invoice description; defaults to the planned term’s (e.g. "DP 30%") or "Pelunasan"'),
	dueDate: isoDate.nullish().transform((v) => v ?? null).describe('Due date (`YYYY-MM-DD`); required before the invoice can be issued'),
	notes: z.string().trim().max(2000).nullish().transform((v) => (v ? v : null)).describe('Internal notes'),
});

/** `POST /invoices/:id/issue`: the dates the issuer confirms (both optional). */
export const invoiceIssueSchema = z
	.object({
		issueDate: isoDate.nullish().transform((v) => v ?? null).describe('Issue date (`YYYY-MM-DD`); defaults to the draft’s, else today'),
		dueDate: isoDate.nullish().transform((v) => v ?? null).describe('Due date (`YYYY-MM-DD`); defaults to the draft’s and must exist by now'),
	})
	.default({ issueDate: null, dueDate: null });

export const salesOrderIdParamSchema = z.object({ orderId: z.string().uuid().describe('Sales order id') });

/** `:ticketId` of `GET /sales/invoices/by-ticket/:ticketId`. */
export const ticketIdParamSchema = z.object({ ticketId: z.string().uuid().describe('Service ticket id') });

/** `GET /sales/invoices/customer-balance`. */
export const customerBalanceQuerySchema = z.object({ customerId: z.string().uuid().describe('Customer to total the open invoices of') });

/** `GET /sales/invoices/customer-options`. */
export const customerOptionsQuerySchema = z.object({ search: z.string().trim().max(100).optional().describe('Matches customer code, name or phone; at most 20 active customers are returned') });

/** Server-side sort of the list endpoint (whitelisted columns, id tie-breaker). */
const invoiceSortSchema = z
	.enum(['code', 'status', 'issueDate', 'dueDate', 'createdAt'])
	.default('createdAt');
const invoiceOrderSchema = z.enum(['asc', 'desc']).default('desc');

export const invoiceListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().positive().max(100).default(20).describe('Rows per page, 1–100'),
	status: z
		.enum([
			'draft',
			'issued',
			'partially_paid',
			'paid',
			'overdue',
			'void',
			'cancelled',
		])
		.optional()
		.describe('Only invoices in this status. `overdue` is accepted but is derived, never stored: prefer the `overdue` filter'),
	customerId: z.string().uuid().optional().describe('Only invoices of this customer'),
	/** The web's down-payment list (`termKind=down_payment`). */
	termKind: z.enum(['down_payment', 'installment', 'settlement']).optional().describe('Only invoices of this billing term kind'),
	/** Code, title, order code or customer name. */
	search: z.string().trim().max(100).optional().describe('Matches code, title, order code or customer name'),
	/** Issued or partly paid with a due date before today (Jakarta). */
	overdue: z
		.enum(['true', 'false'])
		.optional()
		.transform((v) => v === 'true')
		.describe('`true` = only issued or partly paid invoices with a due date before today (Asia/Jakarta)'),
	sort: invoiceSortSchema.describe('Sort column'),
	order: invoiceOrderSchema.describe('Sort direction'),
});

export type TInvoiceListQuery = z.output<typeof invoiceListQuerySchema>;

export type TInvoiceTermCreateInput = z.output<typeof invoiceTermCreateSchema>;
export type TInvoiceIssueInput = z.output<typeof invoiceIssueSchema>;

/**
 * Page settings and filters of `GET /sales/invoices`.
 *
 * @remarks
 * `overdue` is a client-facing boolean the service turns into the
 * repository's `overdueOn` business date; the repository never sees it.
 */
export type TInvoiceListRequest = TInvoiceListQuery & {
	organizationId: string;
};

/**
 * Window for the dashboard's invoiced-sales aggregate (M01).
 *
 * @remarks
 * Business dates (Asia/Jakarta `YYYY-MM-DD`), inclusive. Buckets are keyed on
 * `issue_date`; `draft`, `void` and `cancelled` invoices never count as
 * invoiced.
 */
export const invoiceSummaryQuerySchema = z
	.object({
		from: isoDate.describe('First day of the window (`YYYY-MM-DD`)'),
		to: isoDate.describe('Last day of the window (`YYYY-MM-DD`), inclusive; not before `from`'),
		groupBy: z.enum(['month', 'day']).default('month').describe('Bucket size'),
	})
	.refine((query) => query.from <= query.to, {
		message: 'from must not be after to',
	});

export type TInvoiceSummaryQuery = z.output<typeof invoiceSummaryQuerySchema>;

/** `:id` of an invoice (same check as the finance ledger's id param). */
export const invoiceIdParamSchema = z.object({ id: z.string().uuid().describe('Invoice id') });

/** `:id` of a receipt. */
export const receiptIdParamSchema = z.object({ id: z.string().uuid().describe('Receipt id') });

/* ----------------------------- receipts (AR) ----------------------------- */

export const reasonSchema = z.object({
	reason: z.string().trim().min(1).max(1000).describe('Why the document is voided or reversed'),
});

export const createReceiptSchema = z.object({
	amount: minorAmount.describe('Money received, in IDR minor units'),
	/** B-33 (KF-K3): PPh 23 the customer withheld; amount + this may not exceed the outstanding total. */
	withholdingAmount: minorAmount.default(0).describe('PPh 23 the customer withheld, in IDR minor units; `amount + withholdingAmount` may not exceed the outstanding total'),
	/** The customer's bukti potong number, optional; dropped when nothing was withheld. */
	withholdingSlipNumber: z.string().trim().max(40).nullish().transform((v) => v || null).describe('Customer’s bukti potong number; ignored when nothing was withheld'),
	/** Defaults to today (Jakarta). */
	receivedDate: isoDate.nullish().describe('Date the money arrived (`YYYY-MM-DD`); defaults to today (Asia/Jakarta)'),
	method: z.enum(RECEIPT_METHODS).describe('How the money was paid'),
	reference: z.string().trim().max(100).nullish().transform((v) => v ?? null).describe('Bank or cheque reference'),
	notes: z.string().trim().max(2000).nullish().transform((v) => v ?? null).describe('Notes'),
});

export const receiptListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().positive().max(100).default(20).describe('Rows per page, 1–100'),
	status: z.enum(RECEIPT_STATUSES).optional().describe('Only receipts in this status'),
	/** Free-text over receipt code, reference, invoice code and customer. */
	search: z.string().trim().max(100).optional().describe('Matches receipt code, reference, invoice code or customer name'),
});

export type TCreateReceiptInput = z.output<typeof createReceiptSchema>;
export type TReceiptListQuery = z.output<typeof receiptListQuerySchema>;
