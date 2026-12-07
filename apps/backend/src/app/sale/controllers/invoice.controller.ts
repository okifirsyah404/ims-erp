import { z } from 'zod';
import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import type { TInvoiceItemSelect, TInvoiceSelect, TReceiptSelect } from '@drizzle/schemas/sale.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { exportDate, exportTranslator, listWorkbook, xlsxDownload } from '@shared/export/list-export';
import { INVOICE_EXPORT_COLUMNS } from '../utils/invoice-export-columns';
import { created, ok, okPaginated } from '@http/response';
import {
	customerBalanceQuerySchema,
	customerOptionsQuerySchema,
	invoiceCreateSchema,
	invoiceIdParamSchema,
	invoiceIssueSchema,
	invoiceListQuerySchema,
	invoiceSummaryQuerySchema,
	invoiceTermCreateSchema,
	invoiceUpdateSchema,
	createReceiptSchema,
	reasonSchema,
	salesOrderIdParamSchema,
	ticketIdParamSchema,
} from '../contracts/invoice.contract';
import {
	billingSummarySchema,
	customerBalanceSchema,
	customerOptionSchema,
	invoiceDetailSchema,
	invoiceSchema,
	invoiceSummarySchema,
	receiptSchema,
	ticketBillingSchema,
} from '../contracts/invoice-response.contract';
import { pdfLinkSchema } from '../contracts/sale-response.contract';
import type { TCustomerBalance, TInvoiceSummary } from '../contracts/invoice.repository.interface';
import type { InvoiceService } from '../services/invoice.service';
import type { TBillingSummary, TInvoiceDetail } from '../services/invoice-billing.service';
import type { TTicketBilling } from '../services/ticket-billing.service';
import type { TPdfLink } from '../utils/pdf-link';
import { INVOICE_BILLING_SERVICE_TOKEN, INVOICE_DELIVERY_SERVICE_TOKEN, INVOICE_SERVICE_TOKEN } from '../constants/ar-di';
import { TICKET_BILLING_SERVICE_TOKEN } from '../constants/di';

/** `/docs` must match what the invoice services return. */
export type TInvoiceDocs = [
	AssertDoc<DocFits<TInvoiceSelect, typeof invoiceSchema>>,
	AssertDoc<DocFits<TInvoiceDetail & { items: TInvoiceItemSelect[] }, typeof invoiceDetailSchema>>,
	AssertDoc<DocFits<TReceiptSelect, typeof receiptSchema>>,
	AssertDoc<DocFits<TBillingSummary, typeof billingSummarySchema>>,
	AssertDoc<DocFits<TInvoiceSummary, typeof invoiceSummarySchema>>,
	AssertDoc<DocFits<TCustomerBalance, typeof customerBalanceSchema>>,
	AssertDoc<DocFits<TTicketBilling, typeof ticketBillingSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<InvoiceService['customerOptions']>>[number], typeof customerOptionSchema>>,
	AssertDoc<DocFits<TPdfLink, typeof pdfLinkSchema>>,
];

/**
 * `POST /sales/invoices` takes one of two bodies; the handler picks the term
 * form when the body has a `term` key. Documentation only: each form is parsed
 * by its own schema.
 */
const invoiceCreateDocSchema = z
	.union([invoiceTermCreateSchema, invoiceCreateSchema])
	.describe('Either a billing term of a sales order (has `term`) or a free invoice with `items`');

const NOT_FOUND = 'Invoice not found in the caller’s organization (`sales.invoiceNotFound`)';
const NOT_DRAFT = 'The invoice is not a draft (`sales.invoiceNotDraft`)';
const NOT_SHAREABLE =
	'The invoice is a draft, void or cancelled (`sales.notShareable.invoice`), or it is not in the document registry (`sales.pdfUnavailable.notRegistered`)';

/**
 * REST controller for the sales invoice slice (M09 F4).
 *
 * @remarks
 * `invoice:read/create/update` guard the draft lifecycle; `invoice:issue`
 * guards the ledger event (posting + AR sub-ledger). Codes are minted by the
 * numbering authority (`INV-<YYYYMM>-<#5>`, D8).
 */
export class InvoiceController {
	/** Builds the Elysia plugin mounting `/invoices`. */
	static plugin() {
		const invoices = container.resolve<InvoiceService>(INVOICE_SERVICE_TOKEN);
		const billing = container.resolve(INVOICE_BILLING_SERVICE_TOKEN);
		const ticketBilling = container.resolve(TICKET_BILLING_SERVICE_TOKEN);
		const delivery = container.resolve(INVOICE_DELIVERY_SERVICE_TOKEN);

		const ctxOf = (erp: ErpContext) => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
		});

		return domainPlugin({
			name: 'invoices',
			prefix: '/sales',
			tags: ['Sales'],
			guards: 'erp',
		})
			.get(
				'/invoices',
				async ({ query, erp }) =>
					okPaginated(
						await invoices.list({
							organizationId: erp.organizationId,
							...invoiceListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['invoice:read'] },
					detail: routeDoc({
						summary: 'List invoices',
						exposed: 'listInvoices',
						description:
							'One page of the organization’s sales invoices, newest first. Filter by status, customer, term kind (the down-payment list), free text, or `overdue` (issued or partly paid with a due date before today in Asia/Jakarta). "Overdue" is derived from the due date and never stored as a status.',
						permission: ['invoice:read'],
						query: invoiceListQuerySchema,
						response: invoiceSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/invoices/export',
				async (ctx) => {
					const { query, erp, request } = ctx;
					const { page: _page, limit: _limit, ...filters } = invoiceListQuerySchema.parse(query);
					const rows = await invoices.exportInvoices(
						{
							userId: erp.session.user.id,
							email: erp.session.user.email,
							ip: request.headers.get('x-forwarded-for'),
							userAgent: request.headers.get('user-agent'),
						},
						{ organizationId: erp.organizationId, ...filters },
					);
					const bytes = await listWorkbook('Invoices', INVOICE_EXPORT_COLUMNS, rows, exportTranslator(request.headers));
					return xlsxDownload(bytes, 'invoices', exportDate());
				},
				{
					erp: { permission: ['invoice:export'] },
					detail: routeDoc({
						summary: 'Export invoices to Excel',
						description:
							'M12-16-D: the invoice list with the same filters as `GET /sales/invoices` (without paging) as an `.xlsx` file: up to 5000 rows, column headers in the request language (`Accept-Language`). The export is audited as `export.performed`; a failed audit write fails the export.',
						permission: ['invoice:export'],
						query: invoiceListQuerySchema,
						response: {
							raw: {
								status: 200,
								description: 'The invoices as an Excel workbook (attachment)',
								contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
							},
						},
					}),
				},
			)
			.get(
				'/invoices/summary',
				async ({ query, erp }) =>
					ok(
						await invoices.summary(
							erp.organizationId,
							invoiceSummaryQuerySchema.parse(query),
						),
					),
				{
					erp: { permission: ['invoice:read'] },
					detail: routeDoc({
						summary: 'Get invoiced totals per period',
						description:
							'Invoiced totals for the M01 dashboard: the sum and count of invoices issued inside `[from, to]`, bucketed per month or day with every period present (zero-filled). Only `issued`, `partially_paid` and `paid` invoices count; draft, void and cancelled ones never do.',
						permission: ['invoice:read'],
						query: invoiceSummaryQuerySchema,
						response: invoiceSummarySchema,
					}),
				},
			)
			.get(
				'/invoices/orders/:orderId/summary',
				async ({ params }) => ok(await billing.summary(salesOrderIdParamSchema.parse(params).orderId)),
				{
					erp: { permission: ['invoice:read'] },
					detail: routeDoc({
						summary: 'Get the billing state of a sales order',
						description:
							'Where an order stands in billing, for the order page’s billing card: the amount invoiced, paid, still to invoice and outstanding (void and cancelled invoices do not count), the next planned term of the payment schedule (null for a cancelled order or when none is left), and every invoice of the order.',
						permission: ['invoice:read'],
						params: salesOrderIdParamSchema,
						response: billingSummarySchema,
						errors: { 422: 'The sales order does not exist (`sales.invoiceOrderUnavailable`)' },
					}),
				},
			)
			.get(
				'/invoices/customer-balance',
				async ({ query, erp }) =>
					ok(await invoices.customerBalance(erp.organizationId, customerBalanceQuerySchema.parse(query).customerId)),
				{
					erp: { permission: ['invoice:read'] },
					detail: routeDoc({
						summary: 'Get what a customer still owes',
						description:
							'B-40: a customer’s open receivable: the outstanding total of their issued and partly paid invoices, the part past its due date (Asia/Jakarta) and the number of open invoices.',
						permission: ['invoice:read'],
						query: customerBalanceQuerySchema,
						response: customerBalanceSchema,
					}),
				},
			)
			.get(
				'/invoices/by-ticket/:ticketId',
				async ({ params }) => ok(await ticketBilling.billingOf(ticketIdParamSchema.parse(params).ticketId)),
				{
					erp: { permission: ['service_ticket:read'] },
					detail: routeDoc({
						summary: 'Get the documents billing a service ticket',
						description:
							'B-31: the live quotation (SPH) and invoice billing a service ticket, each null when there is none; the ticket page shows a link instead of the bill buttons. A void or cancelled invoice and a rejected, superseded or lost quotation no longer count. Gated by `service_ticket:read`, not by invoice permissions.',
						permission: ['service_ticket:read'],
						params: ticketIdParamSchema,
						response: ticketBillingSchema,
						errors: [],
					}),
				},
			)
			.get(
				'/invoices/customer-options',
				async ({ query }) => ok(await invoices.customerOptions(customerOptionsQuerySchema.parse(query).search)),
				{
					erp: { permission: ['invoice:create'] },
					detail: routeDoc({
						summary: 'Search customers for a free invoice',
						description:
							'B-42: up to 20 active customers for the picker of an invoice without a sales order. Gated by `invoice:create` because finance has no `customer:read`.',
						permission: ['invoice:create'],
						query: customerOptionsQuerySchema,
						response: customerOptionSchema.array(),
					}),
				},
			)
			.get(
				'/invoices/:id',
				async ({ params, erp }) => {
					const id = invoiceIdParamSchema.parse(params).id;
					const [detail, { items }] = await Promise.all([billing.detail(ctxOf(erp), id), invoices.get(erp.organizationId, id)]);
					return ok({ ...detail, items });
				},
				{
					erp: { permission: ['invoice:read'] },
					detail: routeDoc({
						summary: 'Get an invoice',
						exposed: 'getInvoice',
						description:
							'The invoice page and print: the invoice with its lines, its receipts, the billed sales order (lines and the order’s billing schedule with each issued term’s posted payments). `order` is null for a free invoice.',
						permission: ['invoice:read'],
						params: invoiceIdParamSchema,
						response: invoiceDetailSchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.post(
				'/invoices',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							body && typeof body === 'object' && 'term' in body
								? await billing.createFromTerm(ctxOf(erp), invoiceTermCreateSchema.parse(body))
								: await invoices.create(ctxOf(erp), invoiceCreateSchema.parse(body)),
						),
					),
				{
					erp: { permission: ['invoice:create'] },
					detail: routeDoc({
						summary: 'Create a draft invoice',
						description:
							'Creates an invoice in status `draft` and numbers it (`INV-<YYYYMM>-<#5>`) at once; totals are computed server-side. Two forms: with `term` it drafts one billing term of a sales order (the next planned term, a percentage of the order tax base, an amount including VAT, or the remainder) as a one-line invoice whose term kind (down payment, installment, settlement) follows what is already billed, chosen under a per-order lock so two clicks never bill a term twice; otherwise a free invoice from `items`, for a named active customer or, with `ticketId`, for a paid service ticket (no order then). When `vatEnabled` is sent the server computes every line’s VAT from the rate. Nothing is posted until the invoice is issued.',
						permission: ['invoice:create'],
						body: invoiceCreateDocSchema,
						status: 201,
						response: invoiceSchema,
						successDescription: 'The draft invoice',
						errors: {
							409: 'A live quotation or invoice already bills the ticket (`sales.ticketBilled`)',
							422: 'Term form: the order is missing or cancelled (`sales.invoiceOrderUnavailable`), nothing is left to bill, the amount is empty or exceeds what is left, or no planned term remains (`sales.invoiceTerm.*`). Free form: no customer was chosen or it is inactive (`sales.invoiceCustomerRequired`, `sales.invoiceCustomerInactive`), a ticket invoice names an order (`sales.invoiceTicketWithOrder`) or another customer (`sales.ticketCustomer`), the ticket cannot be billed, or the due date is before the issue date (`sales.invoiceDueBeforeIssue`)',
						},
					}),
				},
			)
			.patch(
				'/invoices/:id',
				async ({ params, body, erp }) =>
					ok(
						await invoices.update(
							ctxOf(erp),
							invoiceIdParamSchema.parse(params).id,
							invoiceUpdateSchema.parse(body),
						),
					),
				{
					erp: { permission: ['invoice:update'] },
					detail: routeDoc({
						summary: 'Edit a draft invoice',
						description:
							'Edits a `draft` invoice: header fields are changed only when sent, `items` replaces every line wholesale, and the totals are recomputed from the lines. At least one field is required. An issued invoice is immutable: correct it by voiding or reversing.',
						permission: ['invoice:update'],
						params: invoiceIdParamSchema,
						body: invoiceUpdateSchema,
						response: invoiceSchema,
						errors: {
							404: NOT_FOUND,
							409: NOT_DRAFT,
							422: 'The due date is before the issue date (`sales.invoiceDueBeforeIssue`)',
						},
					}),
				},
			)
			.post(
				'/invoices/:id/cancel',
				async ({ params, erp }) =>
					ok(
						await invoices.cancel(
							ctxOf(erp),
							invoiceIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['invoice:update'] },
					detail: routeDoc({
						summary: 'Cancel a draft invoice',
						description:
							'Moves a `draft` invoice to `cancelled`. Nothing was posted, so there is no journal impact. A cancelled invoice frees its order term and ticket for billing again. An issued invoice is voided instead.',
						permission: ['invoice:update'],
						params: invoiceIdParamSchema,
						response: invoiceSchema,
						errors: { 404: NOT_FOUND, 409: NOT_DRAFT },
					}),
				},
			)
			// B-41: the invoice PDF link (made once, reused) for download, WhatsApp or email without an integration.
			.post(
				'/invoices/:id/share-link',
				async ({ params, erp }) => ok(await delivery.shareLink(ctxOf(erp), invoiceIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['invoice:issue'] },
					detail: routeDoc({
						summary: 'Get the public PDF link of an invoice',
						exposed: 'getInvoicePdfLink',
						description:
							'The public PDF link of an `issued`, `partially_paid` or `paid` invoice, for download or sending by WhatsApp or email. The first call renders the print view to a PDF, files it on the invoice’s registry document and opens a link; later calls reuse the link while more than a day of validity is left.',
						permission: ['invoice:issue'],
						params: invoiceIdParamSchema,
						response: pdfLinkSchema,
						errors: {
							404: NOT_FOUND,
							422: NOT_SHAREABLE,
							503: 'The server has no PDF renderer configured (`sales.pdfUnavailable.notConfigured`)',
						},
					}),
				},
			)
			.post(
				'/invoices/:id/issue',
				async ({ params, body, erp }) =>
					ok(
						await invoices.issue(
							ctxOf(erp),
							invoiceIdParamSchema.parse(params).id,
							invoiceIssueSchema.parse(body ?? undefined),
						),
					),
				{
					erp: { permission: ['invoice:issue'] },
					detail: routeDoc({
						summary: 'Issue an invoice',
						description:
							'The ledger event of an invoice: moves it `draft → issued`. The body is optional (send `{}` or nothing to keep the draft’s dates); `issueDate` and `dueDate` confirm the dates. In one transaction it posts the journal (DR accounts receivable / CR revenue, CR VAT payable; down-payment settlements release customer advances, service-period lines go to deferred revenue), opens the accounts-receivable sub-ledger row for the grand total, stamps the order’s project, and registers the invoice as a document. `invoice.issued` is published for the automation after the commit. A due date is required.',
						permission: ['invoice:issue'],
						params: invoiceIdParamSchema,
						body: invoiceIssueSchema,
						bodyOptional: true,
						response: invoiceSchema,
						errors: {
							404: NOT_FOUND,
							409: NOT_DRAFT,
							422: 'The invoice has no lines (`sales.invoiceNoItems`), no due date (`sales.invoiceDueDateRequired`) or a due date before the issue date (`sales.invoiceDueBeforeIssue`)',
						},
					}),
				},
			)
			.post(
				'/invoices/:id/void',
				async ({ params, body, erp }) =>
					ok(await billing.void(ctxOf(erp), invoiceIdParamSchema.parse(params).id, reasonSchema.parse(body).reason)),
				{
					erp: { permission: ['invoice:void'] },
					detail: routeDoc({
						summary: 'Void an invoice',
						description:
							'Moves an unpaid `draft` or `issued` invoice to `void` with a reason. An issued invoice has its journal reversed (append-only), its deferred-revenue schedules cancelled, its accounts-receivable item voided and its registry document voided, in one transaction with the invoice locked so a payment cannot slip in. Reverse the invoice’s receipts first when it was paid.',
						permission: ['invoice:void'],
						params: invoiceIdParamSchema,
						body: reasonSchema,
						response: invoiceSchema,
						errors: {
							404: NOT_FOUND,
							409: 'The invoice is paid or partly paid, already void or cancelled, or a credit memo already lowered its open amount (`sales.invoiceNotVoidable`)',
						},
					}),
				},
			)
			.post(
				'/invoices/:id/receipts',
				async ({ params, body, erp, status }) =>
					status(
						201,
						created(
							await invoices.addReceipt(
								ctxOf(erp),
								invoiceIdParamSchema.parse(params).id,
								createReceiptSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['receipt:create'] },
					detail: routeDoc({
						summary: 'Record a receipt on an invoice',
						description:
							'Records money received (kwitansi) against an `issued` or `partially_paid` invoice and recomputes its paid and outstanding totals and its status (`partially_paid`, or `paid` when nothing is outstanding). `amount` plus the PPh 23 the customer withheld (`withholdingAmount`) may not exceed what is outstanding. When PPh 23 was withheld, the same transaction also records the customer\u2019s bukti potong in Tax as our PPh 23 credit (`withheld_from_us`, carrying `withholdingSlipNumber`; ERP-0258). The receipt number (`KW-…`), the receipt, its journal, the receivable update, the tax credit and its registry document commit together; `receipt.recorded` is published afterwards.',
						permission: ['receipt:create'],
						params: invoiceIdParamSchema,
						body: createReceiptSchema,
						status: 201,
						response: receiptSchema,
						successDescription: 'The recorded receipt',
						errors: {
							404: NOT_FOUND,
							409: 'The invoice is not `issued` or `partially_paid` (`sales.invoiceNotPayable`)',
							422: 'The payment plus the PPh 23 withheld exceeds the outstanding amount (`sales.receiptExceeds`)',
						},
					}),
				},
			);
	}
}
