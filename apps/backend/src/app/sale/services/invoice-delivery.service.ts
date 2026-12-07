import { EXPORTED_FINANCE_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { ExportedFinanceService, TInvoiceBankAccount } from '@app/finance/services/exported-finance.service';
import { COMPANY_SERVICE_TOKEN } from '@app/company/constants/di';
import type { CompanyService } from '@app/company/services/company.service';
import { DOCUMENT_SERVICE_TOKEN } from '@app/document/constants/di';
import { type IPdfRenderer, PDF_RENDERER_TOKEN } from '@providers/pdf/pdf-renderer';
import { verifyRenderToken } from '@providers/pdf/render-token';
import { inject, injectable } from 'tsyringe';
import { INVOICE_BILLING_SERVICE_TOKEN, INVOICE_SERVICE_TOKEN } from '../constants/ar-di';
import { SalesNotShareableError, SalesPdfUnavailableError } from '../errors/pdf-link.errors';
import { ensurePdfLink, type TPdfLink, type TPdfLinkDocuments } from '../utils/pdf-link';
import type { InvoiceBillingService } from './invoice-billing.service';
import type { InvoiceService } from './invoice.service';

/** The print view's render kind (token scope). */
export const INVOICE_RENDER_KIND = 'invoice';

/** Statuses whose invoice goes to the customer (B-41): issued, partly paid or paid. */
const SHAREABLE_STATUSES = new Set(['issued', 'partially_paid', 'paid']);

/** The render token covers the organization too: the print view has no session to scope the read. */
const tokenSubject = (organizationId: string, id: string) => `${organizationId}:${id}`;


/**
 * Invoice PDF and public link (B-41, KF-S2): the invoice page can download
 * the invoice as a PDF or send its link by WhatsApp or email without an integration.
 *
 * @remarks
 * Same flow as the SPH (ERP-0067): Chromium renders the admin app's public
 * print view (`/print/invoices/:id?org=…&token=…`), the PDF is filed on the
 * invoice's registry document and shared for `pdf.linkDays` days. The link
 * is made once and reused while it is valid.
 */
@injectable()
export class InvoiceDeliveryService {
	constructor(
		@inject(INVOICE_SERVICE_TOKEN)
		private readonly invoices: Pick<InvoiceService, 'get'>,
		@inject(INVOICE_BILLING_SERVICE_TOKEN)
		private readonly billing: Pick<InvoiceBillingService, 'detail'>,
		@inject(COMPANY_SERVICE_TOKEN)
		private readonly company: Pick<CompanyService, 'get'>,
		@inject(DOCUMENT_SERVICE_TOKEN)
		private readonly documents: TPdfLinkDocuments,
		@inject(PDF_RENDERER_TOKEN)
		private readonly renderer: IPdfRenderer,
		@inject(EXPORTED_FINANCE_SERVICE_TOKEN)
		private readonly finance: Pick<ExportedFinanceService, 'invoiceBankAccounts'>,
	) {}

	/**
	 * What the public print view shows (the same body as `GET /sales/invoices/:id`,
	 * the company profile and the bank accounts the invoice prints), when its
	 * render token is valid; `null` otherwise (the controller answers 404).
	 *
	 * @remarks
	 * The print view has no session, so it cannot read the finance accounts
	 * itself; only the printed fields of the primary VAT / non-VAT account leave
	 * the server.
	 */
	async renderData(
		id: string,
		organizationId: string,
		token: string,
	): Promise<{ invoice: unknown; profile: unknown; banks: { vat: TInvoiceBankAccount | null; nonVat: TInvoiceBankAccount | null } } | null> {
		if (!verifyRenderToken(INVOICE_RENDER_KIND, tokenSubject(organizationId, id), token)) return null;
		const ctx = { organizationId, actorUserId: 'system' };
		const [detail, { items }, profile, banks] = await Promise.all([
			this.billing.detail(ctx, id),
			this.invoices.get(organizationId, id),
			this.company.get(),
			this.finance.invoiceBankAccounts(organizationId),
		]);
		return { invoice: { ...detail, items }, profile, banks };
	}

	/**
	 * The invoice PDF link for the invoice page.
	 *
	 * @throws {InvoiceNotFoundError} Not in the caller's organization
	 * @throws {SalesNotShareableError} A draft, void or cancelled invoice
	 * @throws {SalesPdfUnavailableError} No PDF renderer, or not in the registry
	 */
	async shareLink(ctx: { organizationId: string; actorUserId: string }, id: string): Promise<TPdfLink> {
		const { invoice } = await this.invoices.get(ctx.organizationId, id);
		if (!SHAREABLE_STATUSES.has(invoice.status)) throw new SalesNotShareableError('invoice');
		const link = await ensurePdfLink(
			{ documents: this.documents, renderer: this.renderer },
			{
				kind: INVOICE_RENDER_KIND,
				id,
				actorUserId: ctx.actorUserId,
				tokenSubject: tokenSubject(ctx.organizationId, id),
				query: { org: ctx.organizationId },
			},
		);
		if (typeof link === 'string') throw new SalesPdfUnavailableError(link);
		return link;
	}
}
