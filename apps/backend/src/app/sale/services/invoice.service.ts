import type { CatalogItemType } from '@shared/catalog/catalog-item';
import { type AuditWriter, type TAuditActor } from '@shared/audit';
import { collectPages } from '@shared/export/list-export';
import { recordExport } from '@shared/export/record-export';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { SALES_AUDIT_WRITER_TOKEN } from '../constants/di';
import { inject, injectable } from 'tsyringe';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import type { TTx } from '@drizzle/types';
import { DRIZZLE_TOKEN } from '@di/provider';
import type {
	TInvoiceItemSelect,
	TInvoiceSelect,
} from '@drizzle/schemas/sale.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { EVENT_SERVICE_TOKEN } from '@app/automation/constants/di';
import type { EventService } from '@app/automation/services/event.service';
import { SALE_NUMBERING_SERVICE_TOKEN } from '../constants/di';
import type { SaleNumberingService } from './sale-numbering.service';
import { DOCUMENT_SERVICE_TOKEN } from '@app/document/constants/di';
import type { DocumentService } from '@app/document';
import {
	AR_LEDGER_PORT_TOKEN,
	POSTING_SERVICE_TOKEN,
	AR_ACCOUNT_RESOLVER_TOKEN,
} from '../../finance/constants/ar-di';
import { INVOICE_REPOSITORY_TOKEN, RECEIPT_LEDGER_SERVICE_TOKEN } from '../constants/ar-di';
import type { ReceiptLedgerService } from './receipt-ledger.service';
import { EXPORTED_TAX_SERVICE_TOKEN } from '@app/tax/constants/di';
import type { ExportedTaxService } from '@app/tax/services/exported-tax.service';
import type {
	TCustomerBalance,
	TInvoiceRepository,
	TInvoiceSummary,
} from '../contracts/invoice.repository.interface';
import type {
	TCreateInvoiceInput,
	TInvoiceItemInput,
	TUpdateInvoiceInput,
} from '../contracts/invoice.repository.interface';
import type { IArLedgerPort } from '../../finance/contracts/ar-ledger.port';
import type { PostingService } from '../../finance/services/posting.service';
import type { ArAccountResolverService } from '../../finance/services/ar-account-resolver.service';
import { EXPORTED_CUSTOMER_SERVICE_TOKEN } from '@app/customer/constants/di';
import type { ExportedCustomerService } from '@app/customer/services/exported-customer.service';
import { DEFAULT_VAT_RATE_BPS } from '../utils/quotation-totals';
import { TICKET_BILLING_SERVICE_TOKEN } from '../constants/di';
import type { TicketBillingService } from './ticket-billing.service';
import {
	InvoiceTicketWithOrderError,
	InvoiceCustomerInactiveError,
	InvoiceCustomerRequiredError,
	InvoiceDueDateRequiredError,
	InvoiceDueBeforeIssueError,
	InvoiceNoItemsError,
	InvoiceNotDraftError,
	InvoiceNotFoundError,
	InvoiceNotPayableError,
	ReceiptAlreadyReversedError,
	ReceiptExceedsOutstandingError,
	ReceiptNotFoundError,
} from '../errors/invoice.errors';
import { businessDateOf } from '@utils/business-date.util';
import { invoiceIssuedEvent, receiptRecordedEvent } from '../utils/invoice-events';
import { buildInvoicePosting } from '../utils/invoice-posting';
import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '@app/product/constants/di';
import type { ExportedProductService } from '@app/product/services/exported-product.service';
import { DEFERRED_REVENUE_PORT_TOKEN } from '@app/finance/constants/di';
import type { IDeferredRevenuePort } from '@app/finance/contracts/deferred-revenue.port';
import type {
	TCreateReceiptInput,
	TInvoiceListRequest,
	TReceiptListQuery,
} from '../contracts/invoice.contract';
import type { TReceiptSelect } from '@drizzle/schemas/sale.schema';

export type TInvoiceActionContext = {
	organizationId: string;
	actorUserId: string;
};

/**
 * Invoice application service (M09 F4).
 *
 * @remarks
 * Drafts live in `sales.invoices` (D2); totals are always recomputed
 * server-side from line items. **Issuing** is the ledger event: in ONE
 * transaction it stamps the issue fields, posts DR AR / CR revenue (+ CR tax
 * payable) through the shared posting service (D9 caller-tx contract), and
 * opens the `finance.ar_open_items` sub-ledger row (D3). Issued invoices are
 * immutable here — corrections happen via reversal (F7).
 */
/** Tax code of the PPh 23 rate a customer withholds on a receipt (seeded `PPH23`, B-33). */
export const PPH23_TAX_CODE = 'PPH23';

@injectable()
export class InvoiceService {
	constructor(
		@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase,
		@inject(INVOICE_REPOSITORY_TOKEN)
		private readonly repo: TInvoiceRepository,
		@inject(AR_LEDGER_PORT_TOKEN)
		private readonly arLedger: IArLedgerPort,
		@inject(POSTING_SERVICE_TOKEN) private readonly posting: PostingService,
		@inject(AR_ACCOUNT_RESOLVER_TOKEN)
		private readonly arResolver: ArAccountResolverService,
		@inject(SALE_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: SaleNumberingService,
		@inject(EVENT_SERVICE_TOKEN)
		private readonly outbox: Pick<EventService, 'publish'>,
		/** ERP-0044: issued invoices and receipts are registered documents. */
		@inject(DOCUMENT_SERVICE_TOKEN)
		private readonly documents: Pick<DocumentService, 'register' | 'voidBySource'>,
		/** ERP-0135: revenue discriminator (product category) per invoice line. */
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly products: Pick<ExportedProductService, 'productsById'>,
		/** ERP-0135: service-period lines open finance's deferred-revenue schedules. */
		@inject(DEFERRED_REVENUE_PORT_TOKEN)
		private readonly deferredRevenue: IDeferredRevenuePort,
		/** ERP-0141: the order's live project is stamped on the invoice at issue. */
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN)
		private readonly projects?: Pick<ProjectLookupService, 'liveProjectOfOrder'>,
		/** ERP-0139: receipts post to the ledger and the AR open item. */
		@inject(RECEIPT_LEDGER_SERVICE_TOKEN)
		private readonly receiptLedger?: Pick<ReceiptLedgerService, 'post' | 'reverse'>,
		/** B-42: an invoice without a sales order bills an active customer (customer contract). */
		@inject(EXPORTED_CUSTOMER_SERVICE_TOKEN)
		private readonly customers?: Pick<ExportedCustomerService, 'getActiveCustomer' | 'getSnapshot' | 'activeCustomerOptions'>,
		/** B-31: a paid ticket is billed once (live SPH or invoice). */
		@inject(TICKET_BILLING_SERVICE_TOKEN)
		private readonly ticketBilling?: Pick<TicketBillingService, 'assertBillable'>,
		/** B-33: the PPh 23 rate in force is stamped on a receipt with a withholding (tax contract). */
		@inject(EXPORTED_TAX_SERVICE_TOKEN)
		private readonly taxes?: Pick<ExportedTaxService, 'taxInForce'>,
		/** M12-16-D: list exports are audited. */
		@inject(SALES_AUDIT_WRITER_TOKEN)
		private readonly audit?: Pick<AuditWriter, 'record' | 'recordInTx'>,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
	) {}

	/** M12-16-D: every invoice matching the list filters (up to the export limit), audited. */
	async exportInvoices(actor: TAuditActor, request: Omit<TInvoiceListRequest, 'page' | 'limit'>): Promise<TInvoiceSelect[]> {
		const rows = await collectPages((page, limit) => this.list({ ...request, page, limit } as TInvoiceListRequest));
		const { organizationId, ...filters } = request;
		await recordExport(this.audit, this.transactions, { actor, list: 'invoices', rows: rows.length, organizationId, filters });
		return rows;
	}

	/**
	 * Fetches one filtered page of the tenant's invoices.
	 *
	 * @param request - Tenant, page settings, filters, and the derived
	 * `overdue` flag the client sends (turned into `overdueOn` here)
	 */
	async list(
		request: TInvoiceListRequest,
	): Promise<TPaginationResult<TInvoiceSelect>> {
		const { overdue, ...rest } = request;
		return this.repo.paginate({
			...rest,
			...(overdue ? { overdueOn: businessDateOf() } : {}),
		});
	}

	/** B-40 (KF-S1): what a customer still owes, and how much of it is overdue. */
	customerBalance(organizationId: string, customerId: string): Promise<TCustomerBalance> {
		return this.repo.customerBalance(organizationId, customerId, businessDateOf());
	}

	/** Invoiced totals for one window (M01 dashboard); zero-filled per period. */
	summary(
		organizationId: string,
		range: { from: string; to: string; groupBy: 'month' | 'day' },
	): Promise<TInvoiceSummary> {
		return this.repo.summary(organizationId, range);
	}

	/** Active customers for the invoice-without-order picker (B-42). */
	customerOptions(search?: string): Promise<Array<{ id: string; code: string; name: string }>> {
		return this.customers ? this.customers.activeCustomerOptions(search) : Promise.resolve([]);
	}

	async get(organizationId: string, id: string): Promise<{
		invoice: TInvoiceSelect;
		items: TInvoiceItemSelect[];
	}> {
		const invoice = await this.repo.findById(organizationId, id);
		if (!invoice) throw new InvoiceNotFoundError();
		const items = await this.repo.listItems(organizationId, id);
		return { invoice, items };
	}

	async create(
		ctx: TInvoiceActionContext,
		input: TCreateInvoiceInput,
	): Promise<TInvoiceSelect> {
		this.validateDates(input.issueDate, input.dueDate);
		// B-42 (KF-S6): an invoice without a sales order (service, extra cost,
		// license renewal) names an active customer, snapshotted for the print.
		let customerSnapshot: Awaited<ReturnType<ExportedCustomerService['getSnapshot']>> = null;
		if (!input.orderId && this.customers) {
			if (!input.customerId) throw new InvoiceCustomerRequiredError();
			if (!(await this.customers.getActiveCustomer(input.customerId))) throw new InvoiceCustomerInactiveError();
			customerSnapshot = await this.customers.getSnapshot({ customerId: input.customerId });
		}
		// B-31 (KF-P1): a paid ticket is billed by one invoice without an order.
		if (input.ticketId) {
			if (input.orderId) throw new InvoiceTicketWithOrderError();
			if (this.ticketBilling) await this.ticketBilling.assertBillable(input.ticketId, input.customerId);
		}
		// The server owns the VAT when the caller states it (B-42 form).
		const vatRateBps =
			input.vatEnabled === undefined ? null : input.vatEnabled ? (input.vatRateBps ?? DEFAULT_VAT_RATE_BPS) : 0;
		const items =
			vatRateBps === null
				? input.items
				: input.items.map((item) => ({
						...item,
						taxAmount: Math.round(((item.quantity * item.unitPrice - item.discountAmount) * vatRateBps) / 10_000),
					}));
		return this.database.transaction(async (tx) => {
			const totals = this.totalsOf(items);
			const code = await this.numbering.next('invoice', {
				date: input.issueDate
					? new Date(`${input.issueDate}T12:00:00+07:00`)
					: new Date(),
				tx: tx as TTx,
			});
			const invoice = await this.repo.insert(
				{
					organizationId: ctx.organizationId,
					code,
					invoiceType: input.invoiceType,
					customerId: input.customerId,
					orderId: input.orderId,
					paymentTermId: input.paymentTermId,
					issueDate: input.issueDate,
					dueDate: input.dueDate,
					subtotal: totals.subtotal,
					discountTotal: totals.discountTotal,
					taxTotal: totals.taxTotal,
					grandTotal: totals.grandTotal,
					paidTotal: 0,
					outstandingTotal: 0,
					currencyCode: input.currencyCode,
					status: 'draft',
					notes: input.notes,
					...(input.title ? { title: input.title } : {}),
					...(input.ticketId ? { ticketId: input.ticketId } : {}),
					...(customerSnapshot ? { customerSnapshot } : {}),
					...(vatRateBps === null ? {} : { vatEnabled: vatRateBps > 0, vatRateBps }),
					createdBy: ctx.actorUserId,
				},
				tx as TTx,
			);
			await this.writeItems(ctx, invoice.id, items, tx as TTx);
			return invoice;
		});
	}

	async update(
		ctx: TInvoiceActionContext,
		id: string,
		input: TUpdateInvoiceInput,
	): Promise<TInvoiceSelect> {
		return this.database.transaction(async (tx) => {
			const invoice = await this.mustFind(ctx.organizationId, id, tx);
			if (invoice.status !== 'draft') throw new InvoiceNotDraftError();

			const items =
				input.items ?? this.itemsToInput(await this.repo.listItems(ctx.organizationId, id, tx));
			this.validateDates(input.issueDate ?? invoice.issueDate, input.dueDate ?? invoice.dueDate);

			const totals = this.totalsOf(items);
			const updated = await this.repo.update(
				ctx.organizationId,
				id,
				{
					...(input.customerId !== undefined ? { customerId: input.customerId } : {}),
					...(input.paymentTermId !== undefined ? { paymentTermId: input.paymentTermId } : {}),
					...(input.issueDate !== undefined ? { issueDate: input.issueDate } : {}),
					...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
					...(input.notes !== undefined ? { notes: input.notes } : {}),
					subtotal: totals.subtotal,
					discountTotal: totals.discountTotal,
					taxTotal: totals.taxTotal,
					grandTotal: totals.grandTotal,
				},
				tx,
			);
			if (input.items) {
				await this.writeItems(ctx, id, input.items, tx);
			}
			return updated ?? invoice;
		});
	}

	/** Draft → cancelled. No journal impact (nothing was posted). */
	async cancel(ctx: TInvoiceActionContext, id: string): Promise<TInvoiceSelect> {
		const invoice = await this.mustFind(ctx.organizationId, id);
		if (invoice.status !== 'draft') throw new InvoiceNotDraftError();
		const updated = await this.repo.update(ctx.organizationId, id, {
			status: 'cancelled',
		});
		return updated ?? invoice;
	}

	/**
	 * Issues the invoice: the ledger event of F4. One transaction covers the
	 * status stamp, the journal (DR AR / CR revenue / CR tax payable), the
	 * `ar_open_items` row and the document registry (ERP-0044); `invoice.issued`
	 * is published as a business event (M04) once that transaction has committed.
	 */
	async issue(
		ctx: TInvoiceActionContext,
		id: string,
		dates: { issueDate: string | null; dueDate: string | null } = { issueDate: null, dueDate: null },
	): Promise<TInvoiceSelect> {
		const issued = await this.issueInTransaction(ctx, id, dates);
		await this.outbox.publish('invoice.issued', { type: 'invoice', id: issued.id }, invoiceIssuedEvent(issued));
		return issued;
	}

	private async issueInTransaction(
		ctx: TInvoiceActionContext,
		id: string,
		dates: { issueDate: string | null; dueDate: string | null },
	): Promise<TInvoiceSelect> {
		return this.database.transaction(async (tx) => {
			const found = await this.mustFind(ctx.organizationId, id, tx);
			if (found.status !== 'draft') throw new InvoiceNotDraftError();
			// The web's issue form confirms the dates (M02); otherwise the draft's own.
			const invoice =
				dates.issueDate || dates.dueDate
					? { ...found, issueDate: dates.issueDate ?? found.issueDate, dueDate: dates.dueDate ?? found.dueDate }
					: found;

			const items = await this.repo.listItems(ctx.organizationId, id, tx);
			if (items.length === 0) throw new InvoiceNoItemsError();
			// FU9: no invoice leaves draft without a due date.
			if (!invoice.dueDate) throw new InvoiceDueDateRequiredError();
			if (
				invoice.dueDate &&
				invoice.issueDate &&
				invoice.dueDate < invoice.issueDate
			) {
				throw new InvoiceDueBeforeIssueError();
			}

			const issueDate =
				invoice.issueDate ?? new Date().toISOString().slice(0, 10);

			// ERP-0135: business facts by role; finance's posting rules pick the
			// accounts (DP -> customer advances, revenue per product category,
			// service-period lines -> deferred revenue).
			const productIds = [...new Set(items.map((item) => item.itemId).filter((id): id is string => !!id))];
			const products = productIds.length ? await this.products.productsById(productIds) : new Map();
			const productCategoryById = new Map<string, string | null>(
				[...products.values()].map((product) => [product.id, product.productCategoryId]),
			);
			// ERP-0141: the order's live project tags the invoice and its revenue lines.
			const project = invoice.orderId && this.projects ? await this.projects.liveProjectOfOrder(invoice.orderId) : null;
			const projectId = invoice.projectId ?? project?.id ?? null;
			const advanceBase =
				invoice.termKind === 'settlement' && invoice.orderId
					? await this.repo.sumLiveDownPaymentBase(ctx.organizationId, invoice.orderId, invoice.id, tx)
					: 0;
			const posting = buildInvoicePosting({
				invoice,
				items: items.map((item) => ({
					id: item.id,
					itemType: item.itemType,
					itemId: item.itemId,
					lineTotal: item.lineTotal,
					taxAmount: item.taxAmount,
					servicePeriodStart: item.servicePeriodStart,
					servicePeriodEnd: item.servicePeriodEnd,
				})),
				productCategoryById,
				advanceBase,
				projectId,
			});

			const { entry } = await this.posting.postBusinessEvent(tx, {
				organizationId: ctx.organizationId,
				entryDate: issueDate,
				sourceModule: 'sale',
				sourceType: 'invoice',
				sourceId: invoice.id,
				idempotencyKey: `invoice:${invoice.id}`,
				eventType: 'sale.invoice_issued',
				description: `Invoice ${invoice.code}`,
				lines: posting.lines,
			});
			if (posting.schedules.length > 0) {
				await this.deferredRevenue.createSchedules(tx, {
					organizationId: ctx.organizationId,
					invoiceId: invoice.id,
					issueEntryId: entry.id,
					schedules: posting.schedules,
				});
			}

			await this.arLedger.openItem(
				ctx.organizationId,
				{
					invoiceId: invoice.id,
					customerId: invoice.customerId,
					invoiceDate: issueDate,
					dueDate: invoice.dueDate,
					originalAmount: invoice.grandTotal,
					paidAmount: 0,
					outstandingAmount: invoice.grandTotal,
					currencyCode: invoice.currencyCode,
					status: 'open',
				},
				tx,
			);

			const issued = await this.repo.update(
				ctx.organizationId,
				id,
				{
					status: 'issued',
					issueDate,
					dueDate: invoice.dueDate,
					issuedBy: ctx.actorUserId,
					issuedAt: new Date(),
					outstandingTotal: invoice.grandTotal,
					projectId,
				},
				tx,
			);
			// ERP-0044: the tax invoice joins the registry with its own code.
			// `code` is nullable in the schema (legacy drafts) but `create`
			// always allocates it, so a coded draft is the only issuable state.
			if (invoice.code) {
				await this.documents.register(
					{
						code: invoice.code,
						title: `Faktur - ${invoice.customerSnapshot?.name ?? invoice.title}`,
						documentType: 'invoice',
						module: 'sale',
						sourceType: 'invoice',
						sourceId: invoice.id,
						organizationId: ctx.organizationId,
						issuedOn: issueDate,
						issuedByUserId: ctx.actorUserId,
					},
					tx,
				);
			}
			return issued ?? invoice;
		});
	}

	/* ----------------------------- internals ----------------------------- */

	private async mustFind(
		organizationId: string,
		id: string,
		tx?: TTx,
	): Promise<TInvoiceSelect> {
		const invoice = await this.repo.findById(organizationId, id, tx);
		if (!invoice) throw new InvoiceNotFoundError();
		return invoice;
	}

	private validateDates(issueDate: string | null, dueDate: string | null) {
		if (issueDate && dueDate && dueDate < issueDate) {
			throw new InvoiceDueBeforeIssueError();
		}
	}

	private totalsOf(items: TInvoiceItemInput[]) {
		let subtotal = 0;
		let discountTotal = 0;
		let taxTotal = 0;
		for (const item of items) {
			subtotal += item.quantity * item.unitPrice;
			discountTotal += item.discountAmount;
			taxTotal += item.taxAmount;
		}
		return {
			subtotal,
			discountTotal,
			taxTotal,
			grandTotal: subtotal - discountTotal + taxTotal,
		};
	}

	private itemsToInput(items: TInvoiceItemSelect[]): TInvoiceItemInput[] {
		return items.map((i) => ({
			itemType: (i.itemType as CatalogItemType | null) ?? null,
			itemId: i.itemId ?? null,
			description: i.description,
			quantity: Number(i.quantity),
			unitPrice: i.unitPrice,
			discountAmount: i.discountAmount,
			taxAmount: i.taxAmount,
			servicePeriodStart: i.servicePeriodStart,
			servicePeriodEnd: i.servicePeriodEnd,
		}));
	}

	private async writeItems(
		ctx: TInvoiceActionContext,
		invoiceId: string,
		items: TInvoiceItemInput[],
		tx: TTx,
	): Promise<void> {
		await this.repo.replaceItems(
			ctx.organizationId,
			invoiceId,
			items.map((item) => ({
				organizationId: ctx.organizationId,
				invoiceId,
				itemType: item.itemType,
				itemId: item.itemId,
				description: item.description,
				quantity: item.quantity,
				unitPrice: item.unitPrice,
				discountAmount: item.discountAmount,
				taxAmount: item.taxAmount,
				lineTotal:
					item.quantity * item.unitPrice - item.discountAmount + item.taxAmount,
				currencyCode: 'IDR',
				servicePeriodStart: item.servicePeriodStart ?? null,
				servicePeriodEnd: item.servicePeriodEnd ?? null,
			})),
			tx,
		);
	}

	/* ---------------------------- receipts (AR) ---------------------------- */

	/** One live invoice of this organization, or 404. */
	private async requireInvoice(
		organizationId: string,
		id: string,
	): Promise<TInvoiceSelect> {
		const invoice = await this.repo.findById(organizationId, id);
		if (!invoice) throw new InvoiceNotFoundError();
		return invoice;
	}

	/** Paginated receipts joined with their invoice and customer. */
	listReceipts(
		organizationId: string,
		query: TReceiptListQuery,
	): Promise<
		TPaginationResult<
			TReceiptSelect & { invoiceCode: string | null; customerName: string }
		>
	> {
		return this.repo.paginateReceipts(organizationId, query);
	}

	/** Records a payment against a live invoice and recomputes its status. */
	async addReceipt(
		ctx: TInvoiceActionContext,
		invoiceId: string,
		body: TCreateReceiptInput,
	): Promise<TReceiptSelect> {
		const invoice = await this.requireInvoice(ctx.organizationId, invoiceId);
		if (invoice.status !== 'issued' && invoice.status !== 'partially_paid')
			throw new InvoiceNotPayableError();
		// B-33 (KF-K3): the PPh 23 the customer withheld settles the invoice too.
		const withholding = body.withholdingAmount ?? 0;
		if (body.amount + withholding > invoice.outstandingTotal)
			throw new ReceiptExceedsOutstandingError();
		const receivedDate = body.receivedDate ?? businessDateOf();
		const withholdingTax =
			withholding > 0 ? await this.taxes?.taxInForce(ctx.organizationId, PPH23_TAX_CODE, receivedDate) : null;
		// ERP-0139: the receipt, its journal and the AR open item commit together;
		// P7-5 (T-1): so do its number and its registry entry (no gap).
		const receipt = await this.database.transaction(async (tx) => {
			const code = await this.numbering.next('receipt', {
				date: new Date(`${receivedDate}T12:00:00+07:00`),
				tx,
			});
			const created = await this.repo.addReceipt(
				{
					invoiceId: invoiceId,
					organizationId: ctx.organizationId,
					code,
					receivedDate,
					amount: body.amount,
					withholdingAmount: withholding,
					withholdingTaxId: withholdingTax?.id ?? null,
					withholdingSlipNumber: withholding > 0 ? (body.withholdingSlipNumber ?? null) : null,
					currencyCode: invoice.currencyCode,
					method: body.method,
					reference: body.reference,
					notes: body.notes,
					receivedBy: ctx.actorUserId,
				},
				{ tx },
			);
			if (!created) throw new ReceiptExceedsOutstandingError();
			await this.receiptLedger?.post(tx, created, invoice, false);
			// ERP-0044: a receipt (kuitansi) is an issued document too.
			await this.documents.register(
				{
					code: created.code,
					title: `Kuitansi - ${invoice.customerSnapshot?.name ?? invoice.title}`,
					documentType: 'receipt',
					module: 'sale',
					sourceType: 'receipt',
					sourceId: created.id,
					organizationId: ctx.organizationId,
					issuedOn: created.receivedDate,
					issuedByUserId: ctx.actorUserId,
				},
				tx,
			);
			return created;
		});
		// business event (ADR-0034), with the invoice as it stands after the payment.
		const paid = (await this.repo.findById(ctx.organizationId, invoiceId)) ?? invoice;
		await this.outbox.publish('receipt.recorded', { type: 'receipt', id: receipt.id }, receiptRecordedEvent(receipt, paid));
		return receipt;
	}

	/** Reverses a posted receipt with a reason and restores the invoice. */
	async reverseReceipt(
		ctx: TInvoiceActionContext,
		id: string,
		reason: string,
	): Promise<TReceiptSelect> {
		if (!(await this.repo.findReceipt(ctx.organizationId, id)))
			throw new ReceiptNotFoundError();
		const reversed = await this.database.transaction(async (tx) => {
			const row = await this.repo.reverseReceipt(ctx.organizationId, id, ctx.actorUserId, reason, tx);
			if (!row) throw new ReceiptAlreadyReversedError();
			await this.receiptLedger?.reverse(tx, row, ctx.actorUserId, reason);
			return row;
		});
		// ERP-0044: a reversed receipt is a dead document.
		await this.documents.voidBySource('sale', 'receipt', id);
		return reversed;
	}
}

// Re-export so the error family stays importable from one place in tests.
export { InvoiceNotFoundError };
