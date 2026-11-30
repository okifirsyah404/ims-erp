import { inject, injectable } from 'tsyringe';
import { EXPORTED_INVOICE_SERVICE_TOKEN } from '@app/sale/constants/ar-di';
import type { IExportedInvoiceService } from '@app/sale/contracts/exported-invoice.contract';
import { TRANSACTION_RUNNER_TOKEN, type ITransactionRunner } from '@providers/database/transaction-runner';
import type { AuditWriter, TAuditActor } from '@shared/audit';
import { EXPORT_ROW_LIMIT } from '@shared/export/list-export';
import { recordExport } from '@shared/export/record-export';
import { AR_OPEN_ITEM_REPOSITORY_TOKEN, FINANCE_AUDIT_WRITER_TOKEN } from '../constants/di';
import type { IArOpenItemRepository } from '../contracts/ar-open-item.repository.interface';
import type { TAgingBucket } from '../contracts/payment.contract';
import { agingBucketOf, daysOverdue } from '../utils/aging';

/** One open invoice in the receivables export (M12-16). */
export type TReceivableExportRow = {
	invoiceCode: string | null;
	customerName: string | null;
	invoiceDate: string | null;
	dueDate: string | null;
	daysOverdue: number;
	bucket: TAgingBucket;
	outstandingAmount: number;
};

/**
 * Receivables export (M12-16, KF-R5): one row per open invoice, the same open
 * items the AR aging screen sums per customer, oldest due date first.
 *
 * @remarks
 * The invoice number and the customer name come from the sale module's
 * exported invoice contract (the invoice's code and customer snapshot); an
 * open item without its invoice keeps empty cells rather than failing the
 * export. The export is audited as `export.performed` (OA6, P7-1).
 */
@injectable()
export class ReceivableExportService {
	constructor(
		@inject(AR_OPEN_ITEM_REPOSITORY_TOKEN)
		private readonly openItems: Pick<IArOpenItemRepository, 'listArOpenItemsForAging'>,
		@inject(EXPORTED_INVOICE_SERVICE_TOKEN)
		private readonly invoices: Pick<IExportedInvoiceService, 'findById'>,
		@inject(FINANCE_AUDIT_WRITER_TOKEN)
		private readonly audit?: Pick<AuditWriter, 'record' | 'recordInTx'>,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
	) {}

	/**
	 * @param actor - Who exports, from the session
	 * @param organizationId - The caller's organization
	 * @param filters - `asOfDate` (default today) and an optional `customerId`
	 */
	async exportOpenItems(
		actor: TAuditActor,
		organizationId: string,
		filters: { asOfDate: string; customerId?: string },
	): Promise<TReceivableExportRow[]> {
		const items = (await this.openItems.listArOpenItemsForAging(organizationId, filters.customerId))
			.filter((item) => item.outstandingAmount > 0)
			.slice(0, EXPORT_ROW_LIMIT);
		const rows: TReceivableExportRow[] = [];
		for (const item of items) {
			const invoice = item.invoiceId ? await this.invoices.findById(organizationId, item.invoiceId) : null;
			rows.push({
				invoiceCode: invoice?.code ?? null,
				customerName: invoice?.customerSnapshot?.name ?? null,
				invoiceDate: item.invoiceDate,
				dueDate: item.dueDate,
				daysOverdue: daysOverdue(item.dueDate, filters.asOfDate),
				bucket: agingBucketOf(item.dueDate, filters.asOfDate),
				outstandingAmount: item.outstandingAmount,
			});
		}
		rows.sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
		await recordExport(this.audit, this.transactions, {
			actor,
			list: 'receivables',
			rows: rows.length,
			organizationId,
			filters,
		});
		return rows;
	}
}
