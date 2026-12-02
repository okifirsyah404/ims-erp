import { z } from 'zod';
import { generalLedgerQuerySchema, trialBalanceQuerySchema } from '../contracts/ledger.contract';
import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import { paymentViewSchema } from '@app/payment/contracts/payment-response.contract';
import type { TPaymentSelect } from '@drizzle/schemas/payment.schema';
import type {
	TBankReconciliationItemSelect,
	TBankReconciliationSelect,
	TReportArchiveSelect,
} from '@drizzle/schemas/finance.schema';
import { type AssertDoc, type DocFits, routeDoc, type TRawSuccess } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import {
	AGING_BUCKETS,
	apAgingQuerySchema,
	arAgingQuerySchema,
	balanceSheetQuerySchema,
	cashFlowQuerySchema,
	paymentVoidSchema,
	profitAndLossQuerySchema,
	reconciliationCreateSchema,
	reconciliationItemsSchema,
	reconciliationListQuerySchema,
	reconciliationMatchSchema,
	closeChecklistQuerySchema,
	reportArchiveCreateSchema,
	reportArchiveListQuerySchema,
	supplierBillCreateSchema,
	supplierBillFromOrderSchema,
	supplierBillListQuerySchema,
	type TAgingBucket,
} from '../contracts/payment.contract';
import { ledgerIdParamSchema } from '../contracts/ledger.contract';
import {
	apAgingSchema,
	arAgingSchema,
	autoMatchResultSchema,
	balanceSheetSchema,
	billableOrderSchema,
	cashFlowSchema,
	closeChecklistSchema,
	generalLedgerSchema,
	ledgerBankReconciliationDetailSchema,
	ledgerBankReconciliationSchema,
	ledgerReconciliationItemSchema,
	ledgerReportArchiveSchema,
	ledgerSupplierBillDetailSchema,
	ledgerSupplierBillSchema,
	profitAndLossSchema,
	statementImportResultSchema,
	trialBalanceSchema,
} from '../contracts/ledger-response.contract';
import {
	balanceSheetToCsv,
	cashFlowToCsv,
	profitAndLossToCsv,
} from '../utils/report-csv';
import { statementMappingSchema, type TStatementMapping } from '../utils/bank-statement';
import {
	BANK_RECONCILIATION_SERVICE_TOKEN,
	MONTH_END_CLOSE_SERVICE_TOKEN,
	REPORT_ARCHIVE_SERVICE_TOKEN,
	REPORT_SERVICE_TOKEN,
	SUPPLIER_BILL_SERVICE_TOKEN,
} from '../constants/ar-di';
import type { SupplierBillService, TBillableOrderView, TSupplierBillDetail } from '../services/supplier-bill.service';
import type {
	ReportService,
	TBalanceSheet,
	TCashFlowStatement,
	TGeneralLedger,
	TProfitAndLoss,
	TTrialBalance,
} from '../services/report.service';
import type { ReportArchiveService } from '../services/report-archive.service';
import type { BankReconciliationService } from '../services/bank-reconciliation.service';
import type { MonthEndCloseService, TCloseChecklist } from '../services/month-end-close.service';
import {
	AR_OPEN_ITEM_REPOSITORY_TOKEN,
	AP_OPEN_ITEM_REPOSITORY_TOKEN,
	FINANCIAL_REPORT_EXPORT_SERVICE_TOKEN,
	RECEIVABLE_EXPORT_SERVICE_TOKEN,
} from '../constants/di';
import type { FinancialReportExportService } from '../services/financial-report-export.service';
import type { ReceivableExportService } from '../services/receivable-export.service';
import { agingBucketOf } from '../utils/aging';
import { RECEIVABLE_EXPORT_COLUMNS } from '../utils/receivable-export-columns';
import { exportDate, exportTranslator, listWorkbook, xlsxDownload } from '@shared/export/list-export';
import type { IArOpenItemRepository } from '../contracts/ar-open-item.repository.interface';
import type { IApOpenItemRepository } from '../contracts/ap-open-item.repository.interface';

/**
 * `/docs` must match what the services return. The reconciliation service
 * answers `unknown` (its repository is untyped), so those schemas are checked
 * against the table row types the repository selects instead. The aging
 * reports are built inside their handlers and have no service type to check.
 */
export type TFinanceOperationsDocs = [
	AssertDoc<DocFits<TPaymentSelect, typeof paymentViewSchema>>,
	AssertDoc<DocFits<TSupplierBillDetail, typeof ledgerSupplierBillDetailSchema>>,
	AssertDoc<DocFits<Omit<TSupplierBillDetail, 'items'>, typeof ledgerSupplierBillSchema>>,
	AssertDoc<DocFits<TBillableOrderView, typeof billableOrderSchema>>,
	AssertDoc<DocFits<TTrialBalance, typeof trialBalanceSchema>>,
	AssertDoc<DocFits<TGeneralLedger, typeof generalLedgerSchema>>,
	AssertDoc<DocFits<TProfitAndLoss, typeof profitAndLossSchema>>,
	AssertDoc<DocFits<TBalanceSheet, typeof balanceSheetSchema>>,
	AssertDoc<DocFits<TCashFlowStatement, typeof cashFlowSchema>>,
	AssertDoc<DocFits<TReportArchiveSelect, typeof ledgerReportArchiveSchema>>,
	AssertDoc<DocFits<TCloseChecklist, typeof closeChecklistSchema>>,
	AssertDoc<DocFits<TBankReconciliationSelect, typeof ledgerBankReconciliationSchema>>,
	AssertDoc<DocFits<TBankReconciliationSelect & { items: TBankReconciliationItemSelect[] }, typeof ledgerBankReconciliationDetailSchema>>,
	AssertDoc<DocFits<TBankReconciliationItemSelect, typeof ledgerReconciliationItemSchema>>,
	AssertDoc<DocFits<TStatementMapping, typeof statementMappingSchema>>,
	AssertDoc<DocFits<{ imported: number; skipped: number; errors: { row: number; code: string; value: string }[] }, typeof statementImportResultSchema>>,
	AssertDoc<DocFits<{ matched: number; unmatched: number }, typeof autoMatchResultSchema>>,
];

/** Sets the CSV download headers and returns the body unchanged. */
function csvResponse(
	set: { status?: number | string; headers: Record<string, string> },
	filename: string,
	body: string,
): string {
	set.status = 200;
	set.headers['content-type'] = 'text/csv; charset=utf-8';
	set.headers['content-disposition'] = `attachment; filename="${filename}"`;
	return body;
}

const csvDownload = (description: string): TRawSuccess => ({ raw: { status: 200, description, contentType: 'text/csv' } });
const pdfDownload = (description: string): TRawSuccess => ({ raw: { status: 200, description, contentType: 'application/pdf' } });

/** Query of the billable purchase orders: an optional text search. */
const billableOrdersQuerySchema = z.object({
	search: z.string().trim().max(100).optional().describe('Text matched against the order number, subject and supplier'),
});
/** Path of a statement line of a reconciliation (`:productId` is the statement line id, a leftover name). */
const reconciliationMatchParamsSchema = z.object({
	id: z.string().uuid().describe('Bank reconciliation id'),
	productId: z.string().uuid().describe('Statement line (reconciliation item) id; the segment is named `productId` for historical reasons'),
});
/** Path of a statement line to book as a movement. */
const reconciliationItemParamsSchema = z.object({
	id: z.string().uuid().describe('Bank reconciliation id'),
	itemId: z.string().uuid().describe('Statement line (reconciliation item) id'),
});
/** Body of booking a statement line as a movement. */
const reconciliationTransactionSchema = z.object({
	counterpartAccountId: z.uuid().describe('General-ledger account booked against the cash account (bank fee, interest, …)'),
});

/**
 * REST controller for the payments + AR slice (M09 F4). *
 * @remarks
 * Permissions follow the D5 workflow: `payment:create` (draft),
 * `payment:submit`, `payment:approve` (one approver role), `payment:execute`,
 * `payment:read` for lists and the aging report. Routes live under `/payments`
 * and `/ar`.
 */
export class FinanceOperationsController {
	/** Builds the Elysia plugin mounting `/payments` and `/ar`. */
	static plugin() {
		const bills = container.resolve<SupplierBillService>(
			SUPPLIER_BILL_SERVICE_TOKEN,
		);
		const reports = container.resolve<ReportService>(REPORT_SERVICE_TOKEN);
		const reconciliations =
			container.resolve<BankReconciliationService>(
				BANK_RECONCILIATION_SERVICE_TOKEN,
			);
		const close = container.resolve<MonthEndCloseService>(
			MONTH_END_CLOSE_SERVICE_TOKEN,
		);
		const archives = container.resolve<ReportArchiveService>(
			REPORT_ARCHIVE_SERVICE_TOKEN,
		);
		const arOpenItems = container.resolve<IArOpenItemRepository>(
			AR_OPEN_ITEM_REPOSITORY_TOKEN,
		);
		const apOpenItems = container.resolve<IApOpenItemRepository>(
			AP_OPEN_ITEM_REPOSITORY_TOKEN,
		);
		const receivableExport = container.resolve<ReceivableExportService>(
			RECEIVABLE_EXPORT_SERVICE_TOKEN,
		);
		const reportExport = container.resolve<FinancialReportExportService>(
			FINANCIAL_REPORT_EXPORT_SERVICE_TOKEN,
		);
		/** Who downloads, from the session and request headers (audit, OA6). */
		const actorOf = (erp: ErpContext, request: Request) => ({
			userId: erp.session.user.id,
			email: erp.session.user.email,
			ip: request.headers.get('x-forwarded-for'),
			userAgent: request.headers.get('user-agent'),
		});
		const pdfResponse = (bytes: Uint8Array, filename: string) =>
			new Response(new Blob([bytes as BlobPart]), {
				headers: {
					'Content-Type': 'application/pdf',
					'Content-Disposition': `attachment; filename="${filename}"`,
				},
			});

		const ctxOf = (erp: ErpContext) => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
		});

		/** Errors of a statement-line action on a draft or in-progress reconciliation. */
		const reconciliationNotFound = 'Reconciliation not found (`accounting.bankReconciliationNotFound`)';
		const reconciliationOpenOnly = 'The reconciliation is not draft or in progress (`accounting.bankReconciliationState`)';
		const pdfErrors = {
			503: 'PDF printing is not configured on this server (`finance.reportPdfUnavailable`)',
		};

		return domainPlugin({
			name: 'finance-operations',
			prefix: '/finance',
			tags: ['Accounting'],
			guards: 'erp',
		})
			.post(
				'/payments/:id/void-executed',
				async ({ params, body, erp }) =>
					ok(
						await close.voidExecutedPayment(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							paymentVoidSchema.parse(body),
						),
					),
				{
					erp: { permission: ['payment:approve'] },
					detail: routeDoc({
						summary: 'Void an executed payment',
						description:
							'Reverses an executed payment as a new, append-only correction, in one transaction: rolls back the paid and outstanding amounts on the AR invoices or AP bills it settled, posts the offsetting cash movement and the mirrored journal (money returns), reverses the withholding tax when there was one, and flips the payment to `void` with the reason. Payments to or from employees, freelance wages, investors and project funds cannot be voided here.',
						permission: ['payment:approve'],
						params: ledgerIdParamSchema,
						body: paymentVoidSchema,
						response: paymentViewSchema,
						successDescription: 'The payment, now `void`',
						errors: {
							404: 'Payment not found (`accounting.paymentNotFound`), or the journal of the original payment cannot be found (`accounting.journalEntryNotFound`)',
							409: 'The payment is not executed (`accounting.paymentInvalidTransition`); it pays claims, advances, settlements, wages or investors (`accounting.employeePaymentVoid`); an open-item row it settled is missing (`accounting.openItemNotFound`); or the period of the correction is closed or locked (`accounting.periodLocked`)',
							422: 'The cash account has no general-ledger link (`accounting.cashBankLinkRequired`), or the returning money would take the balance below zero (`accounting.cashBankInsufficientFunds`)',
						},
					}),
				},
			)
			.get(
				'/ar/aging',
				async ({ query, erp }) => {
					const { asOfDate, customerId } = arAgingQuerySchema.parse(query);
					const asOf = asOfDate ?? new Date().toISOString().slice(0, 10);
					const items = await arOpenItems.listArOpenItemsForAging(
						erp.organizationId,
						customerId,
					);
					const byCustomer = new Map<
						string,
						{
							customerId: string | null;
							buckets: Record<TAgingBucket, number>;
							total: number;
						}
					>();
					for (const item of items) {
						const key = item.customerId ?? 'none';
						const entry = byCustomer.get(key) ?? {
							customerId: item.customerId,
							buckets: {
								current: 0,
								d1_30: 0,
								d31_60: 0,
								d61_90: 0,
								d90plus: 0,
							},
							total: 0,
						};
						const bucket = agingBucketOf(item.dueDate, asOf);
						entry.buckets[bucket] += item.outstandingAmount;
						entry.total += item.outstandingAmount;
						byCustomer.set(key, entry);
					}
					const rows = [...byCustomer.values()];
					return ok({
						asOfDate: asOf,
						buckets: AGING_BUCKETS,
						rows,
						grandTotal: rows.reduce((s, r) => s + r.total, 0),
					});
				},
				{
					erp: { permission: ['payment:read'] },
					detail: routeDoc({
						summary: 'Get the receivables aging',
						description:
							'Outstanding receivables per customer in aging buckets (current, 1-30, 31-60, 61-90 and over 90 days past due), computed on demand from the AR sub-ledger as of `asOfDate` (today by default). Optionally for one customer.',
						permission: ['payment:read'],
						query: arAgingQuerySchema,
						response: arAgingSchema,
					}),
				},
			)
			.get(
				'/ar/aging/export',
				async ({ query, erp, request }) => {
					const { asOfDate, customerId } = arAgingQuerySchema.parse(query);
					const asOf = asOfDate ?? exportDate();
					const rows = await receivableExport.exportOpenItems(
						actorOf(erp, request),
						erp.organizationId,
						{ asOfDate: asOf, customerId },
					);
					const bytes = await listWorkbook('Receivables', RECEIVABLE_EXPORT_COLUMNS, rows, exportTranslator(request.headers));
					return xlsxDownload(bytes, 'receivables', asOf);
				},
				{
					erp: { permission: ['payment:export'] },
					detail: routeDoc({
						summary: 'Export open receivables to Excel',
						description:
							'The open receivables as an `.xlsx` file, one row per open invoice (number, customer, dates, days overdue, aging bucket, open amount) as of `asOfDate` (today by default), optionally for one customer. Headers are in the language of `Accept-Language`. The export is audited as `export.performed`.',
						permission: ['payment:export'],
						query: arAgingQuerySchema,
						response: {
							raw: {
								status: 200,
								description: 'The workbook',
								contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
							},
						},
					}),
				},
			)
			/* ---------------- supplier bills (F5) ---------------- */
			.get(
				'/supplier-bills',
				async ({ query, erp }) =>
					okPaginated(
						await bills.list({
							organizationId: erp.organizationId,
							...supplierBillListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['bill:read'] },
					detail: routeDoc({
						summary: 'List supplier bills',
						description: 'One page of supplier bills, without their lines. Filter by status or supplier company.',
						permission: ['bill:read'],
						query: supplierBillListQuerySchema,
						response: ledgerSupplierBillSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/supplier-bills/billable-orders',
				async ({ query }) =>
					ok(await bills.billableOrders(billableOrdersQuerySchema.parse(query).search)),
				{
					erp: { permission: ['bill:create'] },
					detail: routeDoc({
						summary: 'List purchase orders that can be billed',
						description:
							'Purchase orders that received goods and still have received-but-unbilled quantity, with, per line, the quantity already billed and the quantity still billable. Orders without a billable line are left out. This is where a bill from a purchase order starts.',
						permission: ['bill:create'],
						query: billableOrdersQuerySchema,
						response: billableOrderSchema.array(),
					}),
				},
			)
			.post(
				'/supplier-bills/from-purchase-order',
				async ({ body, erp, status }) =>
					status(201, created(await bills.createFromPurchaseOrder(ctxOf(erp), supplierBillFromOrderSchema.parse(body)))),
				{
					erp: { permission: ['bill:create'] },
					detail: routeDoc({
						summary: 'Draft a supplier bill from a purchase order',
						description:
							'Creates a `draft` bill from received purchase order lines: lines are priced at the order unit price and VAT, never more than received minus what live bills already hold (in any organization). Serialized per order, so two users cannot bill the same goods. Nothing is posted until the bill is recorded.',
						permission: ['bill:create'],
						body: supplierBillFromOrderSchema,
						status: 201,
						response: ledgerSupplierBillDetailSchema,
						successDescription: 'The draft bill with its lines',
						errors: {
							422: 'The order received nothing to bill (`accounting.billOrderNotBillable`); a line is unknown, repeated or over the billable quantity (`accounting.billLine.unknown`, `.duplicate`, `.over`); or the expense account is not an active, postable expense account (`accounting.billExpenseAccountInvalid`)',
						},
					}),
				},
			)
			.get(
				'/supplier-bills/:id',
				async ({ params, erp }) =>
					ok(
						await bills.detail(
							erp.organizationId,
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['bill:read'] },
					detail: routeDoc({
						summary: 'Get a supplier bill',
						description: 'One supplier bill with its lines (the lines are empty for a bill entered without a purchase order).',
						permission: ['bill:read'],
						params: ledgerIdParamSchema,
						response: ledgerSupplierBillDetailSchema,
						errors: { 404: 'Bill not found (`accounting.billNotFound`)' },
					}),
				},
			)
			.post(
				'/supplier-bills',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await bills.create(
								ctxOf(erp),
								supplierBillCreateSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['bill:create'] },
					detail: routeDoc({
						summary: 'Create a draft supplier bill',
						description:
							'Creates a `draft` bill from totals, without lines: the grand total is the subtotal plus the tax. Nothing is posted until the bill is recorded. The optional expense account must be an active, postable expense account; without it the posting rule decides.',
						permission: ['bill:create'],
						body: supplierBillCreateSchema,
						status: 201,
						response: ledgerSupplierBillSchema,
						successDescription: 'The draft bill',
						errors: { 422: 'The expense account is not an active, postable expense account (`accounting.billExpenseAccountInvalid`)' },
					}),
				},
			)
			.post(
				'/supplier-bills/:id/cancel',
				async ({ params, erp }) =>
					ok(
						await bills.cancel(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['bill:create'] },
					detail: routeDoc({
						summary: 'Cancel a draft supplier bill',
						description: 'Moves a `draft` bill to `void`. Nothing was posted, so there is no journal impact. A recorded bill cannot be cancelled here.',
						permission: ['bill:create'],
						params: ledgerIdParamSchema,
						response: ledgerSupplierBillSchema,
						successDescription: 'The bill, now `void`',
						errors: {
							404: 'Bill not found (`accounting.billNotFound`)',
							409: 'The bill is not a draft (`accounting.billNotDraft`)',
						},
					}),
				},
			)
			.post(
				'/supplier-bills/:id/record',
				async ({ params, erp }) =>
					ok(
						await bills.record(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['bill:record'] },
					detail: routeDoc({
						summary: 'Record a supplier bill',
						description:
							'Moves a `draft` bill to `approved` and posts the ledger event in one transaction: debit GR/IR clearing and purchase price variance for stock lines, debit expense for the rest, debit input VAT, credit accounts payable; it also opens the AP sub-ledger row (the amount owed). Idempotent through the journal idempotency key. Afterwards a `supplier_bill.recorded` event is published for automation (a publish failure does not undo the bill).',
						permission: ['bill:record'],
						params: ledgerIdParamSchema,
						response: ledgerSupplierBillSchema,
						successDescription: 'The recorded bill',
						errors: {
							404: 'Bill not found (`accounting.billNotFound`), or the period of the bill date does not exist (`accounting.periodNotFound`)',
							409: 'The bill is not a draft (`accounting.billNotDraft`), or the period of the bill date is closed or locked (`accounting.periodLocked`)',
							422: 'No posting rule maps a role of the journal (`accounting.postingRuleNotFound`), or a resolved account is inactive or not postable (`accounting.accountInactive`, `accounting.accountNotPostable`)',
						},
					}),
				},
			)
			.get(
				'/ap/aging',
				async ({ query, erp }) => {
					const { asOfDate, supplierCompanyId } = apAgingQuerySchema.parse(query);
					const asOf = asOfDate ?? new Date().toISOString().slice(0, 10);
					const items = (await apOpenItems.listApOpenItemsForAging(
						erp.organizationId,
						supplierCompanyId,
					)) as Array<{
						supplierCompanyId: string | null;
						dueDate: string | null;
						outstandingAmount: number;
					}>;
					const bySupplier = new Map<
						string,
						{
							supplierCompanyId: string | null;
							buckets: Record<TAgingBucket, number>;
							total: number;
						}
					>();
					for (const item of items) {
						const key = item.supplierCompanyId ?? 'none';
						const entry = bySupplier.get(key) ?? {
							supplierCompanyId: item.supplierCompanyId,
							buckets: {
								current: 0,
								d1_30: 0,
								d31_60: 0,
								d61_90: 0,
								d90plus: 0,
							},
							total: 0,
						};
						const bucket = agingBucketOf(item.dueDate, asOf);
						entry.buckets[bucket] += item.outstandingAmount;
						entry.total += item.outstandingAmount;
						bySupplier.set(key, entry);
					}
					const rows = [...bySupplier.values()];
					return ok({
						asOfDate: asOf,
						buckets: AGING_BUCKETS,
						rows,
						grandTotal: rows.reduce((s, r) => s + r.total, 0),
					});
				},
				{
					erp: { permission: ['bill:read'] },
					detail: routeDoc({
						summary: 'Get the payables aging',
						description:
							'Outstanding supplier bills per supplier company in aging buckets (current, 1-30, 31-60, 61-90 and over 90 days past due), computed on demand from the AP sub-ledger as of `asOfDate` (today by default). Optionally for one supplier.',
						permission: ['bill:read'],
						query: apAgingQuerySchema,
						response: apAgingSchema,
					}),
				},
			)
			/* ---------------- financial reports (F6) ---------------- */
			.get(
				'/reports/trial-balance',
				async ({ query, erp }) => {
					const { startDate, endDate } = trialBalanceQuerySchema.parse(query);
					return ok(await reports.trialBalance({ organizationId: erp.organizationId }, startDate, endDate));
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Get the trial balance',
						description:
							'Per account: the opening balance (everything before `startDate`), the movement in the range and the closing balance, each split into debit and credit columns, with totals and a `balanced` flag. Computed on demand from posted journal lines (posted and reversed entries); accounts with no opening and no movement are left out.',
						permission: ['financial_report:read'],
						query: trialBalanceQuerySchema,
						response: trialBalanceSchema,
					}),
				},
			)
			.get(
				'/reports/general-ledger',
				async ({ query, erp }) => {
					const { accountId, startDate, endDate } = generalLedgerQuerySchema.parse(query);
					return ok(
						await reports.generalLedger({ organizationId: erp.organizationId }, accountId, startDate, endDate),
					);
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Get the general ledger of an account',
						description:
							'Every ledger line of one account in the date range with a running balance on the account normal side, plus the opening and closing balance and the totals.',
						permission: ['financial_report:read'],
						query: generalLedgerQuerySchema,
						response: generalLedgerSchema,
						errors: { 404: 'Account not found (`accounting.accountNotFound`)' },
					}),
				},
			)
			.get(
				'/reports/profit-and-loss',
				async ({ query, erp }) => {
					const { startDate, endDate } = profitAndLossQuerySchema.parse(query);
					return ok(
						await reports.profitAndLoss(
							{ organizationId: erp.organizationId },
							startDate,
							endDate,
						),
					);
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Get the profit and loss statement',
						description:
							'Income statement for the date range, computed on demand from posted journal lines: revenue lines, expense lines, their totals and the net income. Amounts follow the normal side of each account.',
						permission: ['financial_report:read'],
						query: profitAndLossQuerySchema,
						response: profitAndLossSchema,
					}),
				},
			)
			.get(
				'/reports/balance-sheet',
				async ({ query, erp }) => {
					const { asOfDate } = balanceSheetQuerySchema.parse(query);
					return ok(
						await reports.balanceSheet(
							{ organizationId: erp.organizationId },
							asOfDate,
						),
					);
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Get the balance sheet',
						description:
							'Assets, liabilities and equity as of a date, from all posted activity up to and including it. Current earnings not yet closed into equity are added to the equity total, and `unexplained` is the remaining difference (0 when the books balance).',
						permission: ['financial_report:read'],
						query: balanceSheetQuerySchema,
						response: balanceSheetSchema,
					}),
				},
			)
			.get(
				'/reports/cash-flow',
				async ({ query, erp }) => {
					const { startDate, endDate } = cashFlowQuerySchema.parse(query);
					return ok(
						await reports.cashFlow(
							{ organizationId: erp.organizationId },
							startDate,
							endDate,
						),
					);
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Get the cash flow statement',
						description:
							'Direct-method cash flow for the date range: posted entries that touch a cash account, netted per counterpart account and classified into operating, investing and financing by the account cash flow category. Non-cash entries (an unpaid invoice, a write-off) never appear.',
						permission: ['financial_report:read'],
						query: cashFlowQuerySchema,
						response: cashFlowSchema,
					}),
				},
			)
			/* ---------------- statement exports (M12 T30) ---------------- */
			.get(
				'/reports/profit-and-loss.csv',
				async ({ query, erp, set, request }) => {
					const { startDate, endDate } = profitAndLossQuerySchema.parse(query);
					const report = await reports.profitAndLoss(
						{ organizationId: erp.organizationId },
						startDate,
						endDate,
					);
					await reportExport.recordCsv(actorOf(erp, request), erp.organizationId, 'profit-and-loss', { startDate, endDate });
					return csvResponse(
						set,
						`profit-and-loss-${startDate}_${endDate}.csv`,
						profitAndLossToCsv(report),
					);
				},
				{
					erp: { permission: ['financial_report:export'] },
					detail: routeDoc({
						summary: 'Export the profit and loss statement as CSV',
						description: 'The same figures as the profit and loss report, as a CSV download. The export is recorded in the audit log.',
						permission: ['financial_report:export'],
						query: profitAndLossQuerySchema,
						response: csvDownload('The CSV file'),
					}),
				},
			)
			.get(
				'/reports/balance-sheet.csv',
				async ({ query, erp, set, request }) => {
					const { asOfDate } = balanceSheetQuerySchema.parse(query);
					const report = await reports.balanceSheet(
						{ organizationId: erp.organizationId },
						asOfDate,
					);
					await reportExport.recordCsv(actorOf(erp, request), erp.organizationId, 'balance-sheet', { asOfDate });
					return csvResponse(
						set,
						`balance-sheet-${asOfDate}.csv`,
						balanceSheetToCsv(report),
					);
				},
				{
					erp: { permission: ['financial_report:export'] },
					detail: routeDoc({
						summary: 'Export the balance sheet as CSV',
						description: 'The same figures as the balance sheet report, as a CSV download. The export is recorded in the audit log.',
						permission: ['financial_report:export'],
						query: balanceSheetQuerySchema,
						response: csvDownload('The CSV file'),
					}),
				},
			)
			.get(
				'/reports/cash-flow.csv',
				async ({ query, erp, set, request }) => {
					const { startDate, endDate } = cashFlowQuerySchema.parse(query);
					const report = await reports.cashFlow(
						{ organizationId: erp.organizationId },
						startDate,
						endDate,
					);
					await reportExport.recordCsv(actorOf(erp, request), erp.organizationId, 'cash-flow', { startDate, endDate });
					return csvResponse(
						set,
						`cash-flow-${startDate}_${endDate}.csv`,
						cashFlowToCsv(report),
					);
				},
				{
					erp: { permission: ['financial_report:export'] },
					detail: routeDoc({
						summary: 'Export the cash flow statement as CSV',
						description: 'The same figures as the cash flow report, as a CSV download. The export is recorded in the audit log.',
						permission: ['financial_report:export'],
						query: cashFlowQuerySchema,
						response: csvDownload('The CSV file'),
					}),
				},
			)
			/* ---------------- statement PDFs with the letterhead (M12-16, KF-R6) ---------------- */
			.get(
				'/reports/profit-and-loss.pdf',
				async ({ query, erp, request }) => {
					const { startDate, endDate } = profitAndLossQuerySchema.parse(query);
					const bytes = await reportExport.pdf(actorOf(erp, request), erp.organizationId, 'profit-and-loss', { startDate, endDate });
					return pdfResponse(bytes, `profit-and-loss-${startDate}_${endDate}.pdf`);
				},
				{
					erp: { permission: ['financial_report:export'] },
					detail: routeDoc({
						summary: 'Export the profit and loss statement as PDF',
						description: 'The profit and loss statement printed as a PDF with the company letterhead (rendered with Chromium). The export is recorded in the audit log.',
						permission: ['financial_report:export'],
						query: profitAndLossQuerySchema,
						response: pdfDownload('The PDF file'),
						errors: pdfErrors,
					}),
				},
			)
			.get(
				'/reports/balance-sheet.pdf',
				async ({ query, erp, request }) => {
					const { asOfDate } = balanceSheetQuerySchema.parse(query);
					const bytes = await reportExport.pdf(actorOf(erp, request), erp.organizationId, 'balance-sheet', { asOfDate });
					return pdfResponse(bytes, `balance-sheet-${asOfDate}.pdf`);
				},
				{
					erp: { permission: ['financial_report:export'] },
					detail: routeDoc({
						summary: 'Export the balance sheet as PDF',
						description: 'The balance sheet printed as a PDF with the company letterhead (rendered with Chromium). The export is recorded in the audit log.',
						permission: ['financial_report:export'],
						query: balanceSheetQuerySchema,
						response: pdfDownload('The PDF file'),
						errors: pdfErrors,
					}),
				},
			)
			.get(
				'/reports/cash-flow.pdf',
				async ({ query, erp, request }) => {
					const { startDate, endDate } = cashFlowQuerySchema.parse(query);
					const bytes = await reportExport.pdf(actorOf(erp, request), erp.organizationId, 'cash-flow', { startDate, endDate });
					return pdfResponse(bytes, `cash-flow-${startDate}_${endDate}.pdf`);
				},
				{
					erp: { permission: ['financial_report:export'] },
					detail: routeDoc({
						summary: 'Export the cash flow statement as PDF',
						description: 'The cash flow statement printed as a PDF with the company letterhead (rendered with Chromium). The export is recorded in the audit log.',
						permission: ['financial_report:export'],
						query: cashFlowQuerySchema,
						response: pdfDownload('The PDF file'),
						errors: pdfErrors,
					}),
				},
			)
			/* ---------------- monthly report archive (M12 T30) ---------------- */
			.get(
				'/reports/archives',
				async ({ query, erp }) =>
					okPaginated(
						await archives.list({
							organizationId: erp.organizationId,
							...reportArchiveListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'List archived monthly statements',
						description:
							'One page of the frozen monthly statements, newest period first. Filter by year and month. Each row carries its `payload`: the statement exactly as it was when archived.',
						permission: ['financial_report:read'],
						query: reportArchiveListQuerySchema,
						response: ledgerReportArchiveSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/reports/archives/:id',
				async ({ params, erp }) =>
					ok(
						await archives.get(
							erp.organizationId,
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Get an archived statement',
						description: 'One archived statement with its payload.',
						permission: ['financial_report:read'],
						params: ledgerIdParamSchema,
						response: ledgerReportArchiveSchema,
						errors: { 404: 'Archive not found (`accounting.reportArchiveNotFound`)' },
					}),
				},
			)
			.post(
				'/reports/archives',
				async ({ body, erp, status }) => {
					const { periodYear, periodMonth } =
						reportArchiveCreateSchema.parse(body);
					return status(
						201,
						created(
							await archives.archivePeriod(
								ctxOf(erp),
								periodYear,
								periodMonth,
							),
						),
					);
				},
				{
					erp: { permission: ['accounting_period:close'] },
					detail: routeDoc({
						summary: 'Archive the statements of a closed month',
						description:
							'Freezes the profit and loss, balance sheet, cash flow and management pack of a closed or locked month as immutable archive rows, so the approved figures cannot drift after a later posting. Idempotent: it returns only the rows created by this call, an empty list when the month was already archived.',
						permission: ['accounting_period:close'],
						body: reportArchiveCreateSchema,
						status: 201,
						response: ledgerReportArchiveSchema.array(),
						successDescription: 'The archive rows created by this call (empty when already archived)',
						errors: {
							404: 'No accounting period exists for the month (`accounting.periodNotFound`)',
							409: 'The period is still open: close it first (`accounting.reportArchivePeriodOpen`)',
						},
					}),
				},
			)
			/* ---------------- month-end close (F7) ---------------- */
			.get(
				'/close/checklist',
				async ({ query, erp }) => {
					const { periodYear, periodMonth } =
						closeChecklistQuerySchema.parse(query);
					return ok(
						await close.checklist(
							erp.organizationId,
							periodYear,
							periodMonth,
						),
					);
				},
				{
					erp: { permission: ['accounting_period:close'] },
					detail: routeDoc({
						summary: 'Get the month-end close checklist',
						description:
							'The pre-close checks for one month, computed on demand: draft invoices in the month, payments not yet executed, draft supplier bills, open bank reconciliations, plus the number of posted entries (informational). Advisory: closing the period does not require a green checklist.',
						permission: ['accounting_period:close'],
						query: closeChecklistQuerySchema,
						response: closeChecklistSchema,
					}),
				},
			)
			/* ---------------- bank reconciliation (F6) ---------------- */
			.get(
				'/reconciliations',
				async ({ query, erp }) =>
					okPaginated(
						await reconciliations.list({
							organizationId: erp.organizationId,
							...reconciliationListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['cash_bank:read'] },
					detail: routeDoc({
						summary: 'List bank reconciliations',
						description: 'One page of bank reconciliations, newest statement date first, without their statement lines. Filter by cash/bank account or status.',
						permission: ['cash_bank:read'],
						query: reconciliationListQuerySchema,
						response: ledgerBankReconciliationSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/reconciliations/:id',
				async ({ params, erp }) =>
					ok(
						await reconciliations.get(
							erp.organizationId,
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['cash_bank:read'] },
					detail: routeDoc({
						summary: 'Get a bank reconciliation',
						description: 'One bank reconciliation with its statement lines.',
						permission: ['cash_bank:read'],
						params: ledgerIdParamSchema,
						response: ledgerBankReconciliationDetailSchema,
						errors: { 404: reconciliationNotFound },
					}),
				},
			)
			.post(
				'/reconciliations',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await reconciliations.create(
								ctxOf(erp),
								reconciliationCreateSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['cash_bank:reconcile'] },
					detail: routeDoc({
						summary: 'Open a bank reconciliation',
						description:
							'Opens a `draft` reconciliation for a cash/bank account and statement date. It is numbered, and the book balance is a snapshot of the account current balance; the difference to the statement balance is stored.',
						permission: ['cash_bank:reconcile'],
						body: reconciliationCreateSchema,
						status: 201,
						response: ledgerBankReconciliationSchema,
						successDescription: 'The draft reconciliation',
						errors: { 404: 'The cash/bank account does not exist (`accounting.cashBankAccountNotFound`)' },
					}),
				},
			)
			.post(
				'/reconciliations/:id/items',
				async ({ params, body, erp }) => {
					const { items } = reconciliationItemsSchema.parse(body);
					return ok(
						await reconciliations.addItems(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							items,
						),
					);
				},
				{
					erp: { permission: ['cash_bank:reconcile'] },
					detail: routeDoc({
						summary: 'Add statement lines to a reconciliation',
						description: 'Appends 1 to 500 statement lines to a reconciliation that is still `draft`. Lines may already name the book movement they match.',
						permission: ['cash_bank:reconcile'],
						params: ledgerIdParamSchema,
						body: reconciliationItemsSchema,
						response: ledgerReconciliationItemSchema.array(),
						successDescription: 'The lines created',
						errors: {
							404: reconciliationNotFound,
							409: 'The reconciliation is not a draft (`accounting.bankReconciliationState`)',
						},
					}),
				},
			)
			.post(
				'/bank-reconciliations/:id/items/:productId/match',
				async ({ params, body, erp }) => {
					const { cashBankTransactionId } =
						reconciliationMatchSchema.parse(body);
					return ok(
						await reconciliations.matchItem(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							ledgerIdParamSchema.parse({ id: params.productId }).id,
							cashBankTransactionId,
						),
					);
				},
				{
					erp: { permission: ['cash_bank:reconcile'] },
					detail: routeDoc({
						summary: 'Match a statement line to a book movement',
						description:
							'Marks one statement line matched (manually) against a cash/bank movement and moves a `draft` reconciliation to `in_progress`. Note the path: it is `/bank-reconciliations/...`, not `/reconciliations/...`, and the second id is the statement line id.',
						permission: ['cash_bank:reconcile'],
						params: reconciliationMatchParamsSchema,
						body: reconciliationMatchSchema,
						response: ledgerReconciliationItemSchema,
						successDescription: 'The matched line',
						errors: {
							404: 'Reconciliation or statement line not found (`accounting.bankReconciliationNotFound`)',
							409: reconciliationOpenOnly,
						},
					}),
				},
			)
			.post(
				'/reconciliations/:id/reconcile',
				async ({ params, erp }) =>
					ok(
						await reconciliations.reconcile(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['cash_bank:reconcile'] },
					detail: routeDoc({
						summary: 'Mark a bank reconciliation reconciled',
						description:
							'draft or in_progress → reconciled. Requires every statement line to be matched and the statement balance to equal the book balance on the statement date (recomputed now; integer minor units, so the difference must be exactly 0). Stamps who reconciled and when.',
						permission: ['cash_bank:reconcile'],
						params: ledgerIdParamSchema,
						response: ledgerBankReconciliationSchema,
						successDescription: 'The reconciliation, now `reconciled`',
						errors: {
							404: reconciliationNotFound,
							409: 'The reconciliation is not draft or in progress, a statement line is still unmatched, or the statement balance differs from the book balance (`accounting.bankReconciliationState`; the message names the reason)',
						},
					}),
				},
			)
			.post(
				'/reconciliations/:id/close',
				async ({ params, erp }) =>
					ok(
						await reconciliations.close(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['cash_bank:reconcile'] },
					detail: routeDoc({
						summary: 'Close a bank reconciliation',
						description: 'reconciled → closed, the terminal status.',
						permission: ['cash_bank:reconcile'],
						params: ledgerIdParamSchema,
						response: ledgerBankReconciliationSchema,
						successDescription: 'The reconciliation, now `closed`',
						errors: {
							404: reconciliationNotFound,
							409: 'The reconciliation is not `reconciled` (`accounting.bankReconciliationState`)',
						},
					}),
				},
			)
			/* ---------------- bank statement import (ERP-0143) ---------------- */
			.put(
				'/cash-banks/accounts/:id/statement-mapping',
				async ({ params, body, erp }) =>
					ok(await reconciliations.setStatementMapping(ctxOf(erp), ledgerIdParamSchema.parse(params).id, body)),
				{
					erp: { permission: ['cash_bank:reconcile'] },
					detail: routeDoc({
						summary: 'Save the bank statement CSV layout of an account',
						description:
							"Stores how this bank's statement CSV is laid out (columns, date format, amount mode) on the cash/bank account, so statements can be imported into reconciliations. Replaces the previous mapping. Which columns are required depends on `amountMode`.",
						permission: ['cash_bank:reconcile'],
						params: ledgerIdParamSchema,
						body: statementMappingSchema,
						response: statementMappingSchema,
						successDescription: 'The saved mapping, with defaults filled in',
						errors: { 404: 'Cash/bank account not found (`accounting.cashBankAccountNotFound`)' },
					}),
				},
			)
			.post(
				'/reconciliations/:id/statement',
				async ({ params, body, erp }) => {
					const file = body && typeof body === 'object' && 'file' in body ? (body as { file: unknown }).file : undefined;
					return ok(await reconciliations.importStatement(ctxOf(erp), ledgerIdParamSchema.parse(params).id, file));
				},
				{
					erp: { permission: ['cash_bank:reconcile'] },
					detail: routeDoc({
						summary: 'Import a bank statement CSV',
						description:
							'Reads a bank statement CSV (`.csv` or `.txt`, up to 5 MB) with the mapping saved on the account and adds its lines to a draft or in-progress reconciliation. All rows or none: a row error is returned with a 200 and nothing is imported. Lines already present (same date, direction, amount and text) are skipped, so an overlapping export can be imported again.',
						permission: ['cash_bank:reconcile'],
						params: ledgerIdParamSchema,
						upload: { field: 'file', description: 'The bank statement export (`.csv` or `.txt`)' },
						response: statementImportResultSchema,
						successDescription: '`imported` and `skipped` line counts, or `errors` per row (then nothing was imported)',
						errors: {
							404: 'Reconciliation or its cash/bank account not found (`accounting.bankReconciliationNotFound`, `accounting.cashBankAccountNotFound`)',
							409: reconciliationOpenOnly,
							422: 'The file is not `.csv`/`.txt`, is empty or larger than 5 MB (`accounting.statementFile.type`, `.empty`, `.size`), or the account has no statement mapping yet (`accounting.statementMappingMissing`)',
						},
					}),
				},
			)
			.post(
				'/reconciliations/:id/auto-match',
				async ({ params, erp }) => ok(await reconciliations.autoMatch(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['cash_bank:reconcile'] },
					detail: routeDoc({
						summary: 'Auto-match imported statement lines',
						description:
							'Matches the unmatched imported lines to posted book movements of the account that no other line uses: same amount and direction, date within 3 days, and the reference where there is one. A `draft` reconciliation that gets a match moves to `in_progress`.',
						permission: ['cash_bank:reconcile'],
						params: ledgerIdParamSchema,
						response: autoMatchResultSchema,
						errors: {
							404: reconciliationNotFound,
							409: reconciliationOpenOnly,
						},
					}),
				},
			)
			.post(
				'/reconciliations/:id/items/:itemId/transaction',
				async ({ params, body, erp }) => {
					const { counterpartAccountId } = reconciliationTransactionSchema.parse(body);
					return ok(
						await reconciliations.createTransaction(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							ledgerIdParamSchema.parse({ id: (params as { itemId: string }).itemId }).id,
							counterpartAccountId,
						),
					);
				},
				{
					erp: { permission: ['cash_bank:reconcile'] },
					detail: routeDoc({
						summary: 'Book a statement line as a cash/bank movement',
						description:
							'For an unmatched imported line without a book movement (a bank fee, interest, a transfer never entered): posts it as a cash/bank movement against `counterpartAccountId` (with its journal) and matches the line to it. A `draft` reconciliation moves to `in_progress`.',
						permission: ['cash_bank:reconcile'],
						params: reconciliationItemParamsSchema,
						body: reconciliationTransactionSchema,
						response: ledgerReconciliationItemSchema,
						successDescription: 'The statement line, now matched',
						errors: {
							404: 'Reconciliation or statement line not found (`accounting.bankReconciliationNotFound`); or the movement cannot be posted: unknown account or no period for the date',
							409: 'The reconciliation is not draft or in progress, or the line is already matched or lacks a date, direction or amount (`accounting.bankReconciliationState`); or the period of the line date is closed or locked (`accounting.periodLocked`)',
							422: 'The cash account is inactive or has no general-ledger link, an outgoing line exceeds the balance, or the counterpart account is not postable (`accounting.cashBankAccountInactive`, `accounting.cashBankLinkRequired`, `accounting.cashBankInsufficientFunds`, `accounting.accountNotPostable`)',
						},
					}),
				},
			);
	}
}
