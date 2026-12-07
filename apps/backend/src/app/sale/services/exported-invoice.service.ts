import { inject, injectable } from 'tsyringe';
import type { TInvoiceItemSelect, TInvoiceSelect } from '@drizzle/schemas/sale.schema';
import { INVOICE_REPOSITORY_TOKEN } from '../constants/ar-di';
import type { TInvoiceRepository } from '../contracts/invoice.repository.interface';
import type { IExportedInvoiceService, TOrderInvoices } from '../contracts/exported-invoice.contract';

/**
 * Cross-module export facade for the sales module's invoices.
 *
 * @remarks
 * Consumed by Accounting (AR sub-ledger mirror + month-end close checklist)
 * through `EXPORTED_INVOICE_SERVICE_TOKEN`. It deliberately depends **only on
 * Sales' own invoice repository** — never on another module's service — so
 * cross-module consumers cannot create a service-to-service dependency cycle.
 * Domain rules stay in `InvoiceService`; this class relays the two queries and
 * one write another module legitimately needs.
 */
@injectable()
export class ExportedInvoiceService implements IExportedInvoiceService {
	constructor(
		@inject(INVOICE_REPOSITORY_TOKEN)
		private readonly invoices: Pick<
			TInvoiceRepository,
			| 'findById'
			| 'update'
			| 'countDraftsInWindow'
			| 'listTaxInvoicesInRange'
			| 'listItems'
			| 'countReceiptsByWithholdingTaxIds'
		> &
			Partial<Pick<TInvoiceRepository, 'listByOrder' | 'listReceipts'>>,
	) {}

	countReceiptsByWithholdingTaxIds(organizationId: string, taxIds: readonly string[]): Promise<Map<string, number>> {
		return this.invoices.countReceiptsByWithholdingTaxIds(organizationId, taxIds);
	}

	findById(organizationId: string, id: string, tx?: unknown): Promise<TInvoiceSelect | null> {
		return this.invoices.findById(organizationId, id, tx);
	}

	/** The invoice totals the AR sub-ledger mirrors (`paid_total`, `outstanding_total`, `status`). */
	updateTotals(
		organizationId: string,
		id: string,
		patch: { paidTotal?: number; outstandingTotal?: number; status?: string },
		tx?: unknown,
	): Promise<TInvoiceSelect | null> {
		return this.invoices.update(organizationId, id, patch, tx);
	}

	countDraftsInWindow(organizationId: string, startDate: string, endDate: string): Promise<number> {
		return this.invoices.countDraftsInWindow(organizationId, startDate, endDate);
	}

	async listTaxInvoices(
		organizationId: string,
		startDate: string,
		endDate: string,
	): Promise<Array<{ invoice: TInvoiceSelect; items: TInvoiceItemSelect[] }>> {
		const rows = await this.invoices.listTaxInvoicesInRange(organizationId, startDate, endDate);
		return Promise.all(rows.map(async (invoice) => ({ invoice, items: await this.invoices.listItems(organizationId, invoice.id) })));
	}

	async invoicesOfOrders(organizationId: string, orderIds: readonly string[]): Promise<TOrderInvoices[]> {
		const { listByOrder, listReceipts } = this.invoices;
		if (!listByOrder || !listReceipts) return [];
		const lists = await Promise.all(orderIds.map((orderId) => listByOrder.call(this.invoices, orderId)));
		const rows = lists.flat().filter((invoice) => invoice.organizationId === null || invoice.organizationId === organizationId);
		return Promise.all(rows.map(async (invoice) => ({ invoice, receipts: await listReceipts.call(this.invoices, organizationId, invoice.id) })));
	}
}

