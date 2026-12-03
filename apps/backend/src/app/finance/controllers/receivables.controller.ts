import { container } from 'tsyringe';
import { z } from 'zod';
import type { ErpContext } from '@authorization/elysia-auth';
import type {
	TArOpenItemSelect,
	TCashBankTransactionSelect,
	TCreditMemoSelect,
	TDeferredRevenueScheduleSelect,
} from '@drizzle/schemas/finance.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { isoDate, ledgerIdParamSchema } from '../contracts/ledger.contract';
import {
	deferredRevenueRunResultSchema,
	gatewaySettlementResultSchema,
	ppnSettlementResultSchema,
	receivableCashMovementSchema,
	receivableCreditMemoSchema,
	receivableDeferredScheduleSchema,
	receivableOpenItemSchema,
	taxPaymentResultSchema,
	taxPaymentReversalSchema,
} from '../contracts/receivables-response.contract';
import {
	DEFERRED_REVENUE_SERVICE_TOKEN,
	GATEWAY_SETTLEMENT_SERVICE_TOKEN,
	RECEIVABLE_ADJUSTMENT_SERVICE_TOKEN,
} from '../constants/di';
import type { GatewaySettlementService } from '../services/gateway-settlement.service';
import { TAX_LEDGER_SERVICE_TOKEN } from '../constants/di';
import {
	PAYROLL_PAYMENT_ROLES,
	type TPpnSettlementResult,
	type TaxLedgerService,
} from '../services/tax-ledger.service';
import { CASH_BANK_REVERSAL_REASON_MAX_LENGTH, CASH_BANK_REVERSAL_REASON_MIN_LENGTH } from '../services/cash-bank.service';
import type { DeferredRevenueService, TAmortisationRunResult } from '../services/deferred-revenue.service';
import type { ReceivableAdjustmentService } from '../services/receivable-adjustment.service';

/** Drift guard: each documented response must match what the service returns. */
export type TReceivableDocs = [
	AssertDoc<DocFits<TCreditMemoSelect, typeof receivableCreditMemoSchema>>,
	AssertDoc<DocFits<TArOpenItemSelect, typeof receivableOpenItemSchema>>,
	AssertDoc<DocFits<TDeferredRevenueScheduleSelect, typeof receivableDeferredScheduleSchema>>,
	AssertDoc<DocFits<TCashBankTransactionSelect, typeof receivableCashMovementSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<GatewaySettlementService['record']>>, typeof gatewaySettlementResultSchema>>,
	AssertDoc<DocFits<TPpnSettlementResult, typeof ppnSettlementResultSchema>>,
	AssertDoc<DocFits<TAmortisationRunResult, typeof deferredRevenueRunResultSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<TaxLedgerService['payTax']>>, typeof taxPaymentResultSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<TaxLedgerService['reverseTaxPayment']>>, typeof taxPaymentReversalSchema>>,
];

const pageQuery = {
	page: z.coerce.number().int().positive().default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().positive().max(100).default(20).describe('Rows per page, 1 to 100'),
};
const creditMemoListQuerySchema = z.object({
	...pageQuery,
	invoiceId: z.string().uuid().optional().describe('Only memos of this invoice'),
	status: z.enum(['draft', 'issued', 'applied', 'void']).optional().describe('Only memos in this status'),
});
const creditMemoCreateSchema = z.object({
	invoiceId: z.string().uuid().describe('Invoice to credit; it must be issued or partially paid with an open amount'),
	memoDate: isoDate.describe('Memo date, `YYYY-MM-DD`; the journal is dated this day when the memo is applied'),
	amount: z
		.number()
		.int()
		.positive()
		.max(Number.MAX_SAFE_INTEGER)
		.describe('Credited amount including VAT, in IDR minor units; not above the open amount of the invoice'),
	reason: z.string().trim().min(1).max(500).describe('Why the invoice is credited'),
});
const reasonSchema = z.object({ reason: z.string().trim().min(1).max(500).describe('The reason, 1 to 500 characters') });
const invoiceParamSchema = z.object({ invoiceId: z.string().uuid().describe('Invoice whose receivable is meant') });
const deferredListQuerySchema = z.object({
	...pageQuery,
	status: z.enum(['active', 'completed', 'cancelled']).optional().describe('Only schedules in this status'),
});
const gatewaySettlementSchema = z.object({
	cashBankAccountId: z.string().uuid().describe('Cash/bank account that receives the net payout; must be active and linked to a ledger account'),
	settlementDate: isoDate.describe('Payout date, `YYYY-MM-DD`'),
	grossAmount: z
		.number()
		.int()
		.positive()
		.max(Number.MAX_SAFE_INTEGER)
		.describe('What the provider collected, in IDR minor units; must be larger than the fee'),
	feeAmount: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).describe("The provider's fee deducted from the payout, in IDR minor units; 0 for none"),
	reference: z.string().trim().min(1).max(100).describe("The provider's payout reference"),
});
const ppnSettlementSchema = z.object({
	year: z.number().int().min(2000).max(2100).describe('Year of the month to settle'),
	month: z.number().int().min(1).max(12).describe('Month to settle, 1 to 12'),
});
/** ERP-0259 (M10-11): a deposit pays one period recap; the liability follows its tax kind. */
const taxPaymentSchema = z.object({
	taxRecordId: z.string().uuid().describe('The period recap (`tax.tax_records`) being paid; it must be verified, filed or corrected and of a kind paid to the state (PPN, PPN output, PPh)'),
	cashBankAccountId: z.string().uuid().describe('Cash/bank account the money leaves; must be active, linked to a ledger account and hold enough balance'),
	paymentDate: isoDate.describe('Payment date, `YYYY-MM-DD`'),
	amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).describe('Amount paid, in IDR minor units; not above what is still owed for the period'),
	reference: z.string().trim().min(1).max(100).describe('Payment reference, e.g. the billing code'),
});
const taxPaymentParamSchema = z.object({ id: z.string().uuid().describe('Id of the tax payment (the deposit), as returned in `taxPayment.paymentId`') });
const taxPaymentReverseSchema = z.object({
	reason: z.string().trim().min(CASH_BANK_REVERSAL_REASON_MIN_LENGTH).max(CASH_BANK_REVERSAL_REASON_MAX_LENGTH).describe('Why the deposit is cancelled, 10 to 500 characters; kept on the movement and the audit row'),
});
const payrollPaymentSchema = z.object({
	role: z.enum(PAYROLL_PAYMENT_ROLES).describe('Liability being paid: salary payable or BPJS payable'),
	cashBankAccountId: z.string().uuid().describe('Cash/bank account the money leaves; must be active, linked to a ledger account and hold enough balance'),
	paymentDate: isoDate.describe('Payment date, `YYYY-MM-DD`'),
	amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).describe('Amount paid, in IDR minor units'),
	reference: z.string().trim().min(1).max(100).describe('Payment reference'),
});
const deferredRunSchema = z.object({
	year: z.number().int().min(2000).max(2100).describe('Year of the month to amortise through'),
	month: z.number().int().min(1).max(12).describe('Month to amortise through, 1 to 12'),
});

/** What the posting of a journal can answer on top of a route's own errors. */
const POSTING_ERRORS = {
	404: 'No accounting period exists for the posting date (`accounting.periodNotFound`)',
	409: 'The accounting period of the posting date is closed (`accounting.periodLocked`)',
	422: 'No active posting rule maps a role the journal needs (`accounting.postingRuleNotFound`)',
} as const;

/** What moving money on a cash/bank account can answer. */
const CASH_ACCOUNT_ERRORS = {
	404: 'The cash/bank account does not exist (`accounting.cashBankAccountNotFound`), or no accounting period exists for the date (`accounting.periodNotFound`)',
	409: 'The accounting period of the date is closed (`accounting.periodLocked`)',
} as const;

/**
 * Receivable adjustments and deferred revenue (ERP-0135).
 *
 * @remarks
 * `/finance/credit-memos*` (credit notes against issued invoices),
 * `/finance/ar/write-offs` + `/finance/ar/:invoiceId/write-off/*`
 * (maker-checker write-off), `/finance/deferred-revenue*` (schedules and the
 * monthly amortisation run). HTTP only.
 */
export class ReceivablesController {
	static plugin() {
		const adjustments = container.resolve<ReceivableAdjustmentService>(RECEIVABLE_ADJUSTMENT_SERVICE_TOKEN);
		const deferred = container.resolve<DeferredRevenueService>(DEFERRED_REVENUE_SERVICE_TOKEN);
		const settlements = container.resolve<GatewaySettlementService>(GATEWAY_SETTLEMENT_SERVICE_TOKEN);
		const taxLedger = container.resolve<TaxLedgerService>(TAX_LEDGER_SERVICE_TOKEN);
		const ctxOf = (erp: ErpContext) => ({ organizationId: erp.organizationId, actorUserId: erp.session.user.id });

		return domainPlugin({ name: 'finance-receivables', prefix: '/finance', tags: ['Finance'], guards: 'erp' })
			/* ---------------- credit memos ---------------- */
			.get(
				'/credit-memos',
				async ({ query, erp }) =>
					okPaginated(
						await adjustments.listCreditMemos({
							organizationId: erp.organizationId,
							...creditMemoListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['credit_memo:read'] },
					detail: routeDoc({
						summary: 'List credit memos',
						description: 'Paginated credit memos of the organization, optionally filtered by invoice or status.',
						permission: ['credit_memo:read'],
						query: creditMemoListQuerySchema,
						response: receivableCreditMemoSchema,
						paginated: true,
					}),
				},
			)
			.post(
				'/credit-memos',
				async ({ body, erp, status }) =>
					status(201, created(await adjustments.createCreditMemo(ctxOf(erp), creditMemoCreateSchema.parse(body)))),
				{
					erp: { permission: ['credit_memo:create'] },
					detail: routeDoc({
						summary: 'Draft a credit memo',
						description:
							'Drafts a credit memo against an issued invoice. The number is allocated in the same transaction and the VAT part is the invoice VAT ratio of the amount (half-up). Nothing is posted and the open amount does not change until the memo is applied.',
						permission: ['credit_memo:create'],
						body: creditMemoCreateSchema,
						response: receivableCreditMemoSchema,
						status: 201,
						successDescription: 'The draft credit memo',
						errors: {
							422: 'The invoice does not exist or is not open (issued or partially paid), or the amount exceeds its open amount (`accounting.creditMemoAmount`)',
						},
					}),
				},
			)
			.post(
				'/credit-memos/:id/apply',
				async ({ params, erp }) =>
					ok(await adjustments.applyCreditMemo(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['credit_memo:apply'] },
					detail: routeDoc({
						summary: 'Apply a credit memo',
						description:
							'`draft → applied`. Posts the credit (Dr sales returns and VAT output / Cr receivable) dated the memo date and lowers the open amount of the invoice and of its receivable; the invoice status follows (`paid` when nothing is left). One transaction.',
						permission: ['credit_memo:apply'],
						params: ledgerIdParamSchema,
						response: receivableCreditMemoSchema,
						successDescription: 'The applied credit memo',
						errors: {
							404: `The credit memo does not exist (\`accounting.creditMemoNotFound\`), or the posting period is missing (\`accounting.periodNotFound\`)`,
							409: 'The memo is not a draft or has no invoice (`accounting.creditMemoTransition`), or the posting period is closed (`accounting.periodLocked`)',
							422: 'The invoice is no longer open or the memo exceeds its open amount (`accounting.creditMemoAmount`), or a posting rule is missing (`accounting.postingRuleNotFound`)',
						},
					}),
				},
			)
			.post(
				'/credit-memos/:id/void',
				async ({ params, body, erp }) =>
					ok(
						await adjustments.voidCreditMemo(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							reasonSchema.parse(body).reason,
						),
					),
				{
					erp: { permission: ['credit_memo:void'] },
					detail: routeDoc({
						summary: 'Void a credit memo',
						description:
							'A draft becomes `void`. An applied memo is reversed (a mirrored journal with the reason in its description), the open amount of the invoice and receivable is restored and the memo becomes `void`. A `void` or `issued` memo cannot be voided.',
						permission: ['credit_memo:void'],
						params: ledgerIdParamSchema,
						body: reasonSchema,
						response: receivableCreditMemoSchema,
						successDescription: 'The voided credit memo',
						errors: {
							404: 'The credit memo does not exist (`accounting.creditMemoNotFound`)',
							409: 'The memo is already void or not applicable (`accounting.creditMemoTransition`), including an applied memo whose receivable was written off or voided; or the reversal is refused (`accounting.journalAlreadyReversed`, `accounting.reversalPeriodLocked`, `accounting.noOpenPeriodForReversal`)',
						},
					}),
				},
			)
			/* ---------------- write-offs ---------------- */
			.get(
				'/ar/write-offs',
				async ({ erp }) => ok(await adjustments.listWriteOffRequests(erp.organizationId)),
				{
					erp: { permission: ['ar_write_off:read'] },
					detail: routeDoc({
						summary: 'List pending write-off requests',
						description:
							'Receivables that have a write-off request waiting for approval. Not paginated: the whole list is returned.',
						permission: ['ar_write_off:read'],
						response: z.array(receivableOpenItemSchema),
					}),
				},
			)
			.post(
				'/ar/:invoiceId/write-off/request',
				async ({ params, body, erp }) =>
					ok(
						await adjustments.requestWriteOff(
							ctxOf(erp),
							invoiceParamSchema.parse(params).invoiceId,
							reasonSchema.parse(body).reason,
						),
					),
				{
					erp: { permission: ['ar_write_off:request'] },
					detail: routeDoc({
						summary: 'Request a write-off',
						description:
							'The maker asks to write off the whole open amount of the invoice receivable. Only records the request (reason, requester, time); nothing is posted until another user approves it.',
						permission: ['ar_write_off:request'],
						params: invoiceParamSchema,
						body: reasonSchema,
						response: receivableOpenItemSchema,
						successDescription: 'The receivable with the pending request',
						errors: {
							409: 'The invoice has no receivable, it is not open or partially paid with an amount left, or a request is already pending (`accounting.writeOffNotAllowed`)',
						},
					}),
				},
			)
			.post(
				'/ar/:invoiceId/write-off/cancel',
				async ({ params, erp }) =>
					ok(await adjustments.cancelWriteOff(ctxOf(erp), invoiceParamSchema.parse(params).invoiceId)),
				{
					erp: { permission: ['ar_write_off:request'] },
					detail: routeDoc({
						summary: 'Withdraw a write-off request',
						description:
							'Clears the pending write-off request of the receivable (reason, requester, time). Any user holding the request permission may withdraw it, not only the requester.',
						permission: ['ar_write_off:request'],
						params: invoiceParamSchema,
						response: receivableOpenItemSchema,
						successDescription: 'The receivable without the request',
						errors: { 409: 'No request is pending, or the receivable was already written off (`accounting.writeOffNotRequested`)' },
					}),
				},
			)
			.post(
				'/ar/:invoiceId/write-off/approve',
				async ({ params, erp }) =>
					ok(await adjustments.approveWriteOff(ctxOf(erp), invoiceParamSchema.parse(params).invoiceId)),
				{
					erp: { permission: ['ar_write_off:approve'] },
					detail: routeDoc({
						summary: 'Approve a write-off',
						description:
							'The checker approves a pending request and posts the write-off today (Dr bad debt expense / Cr receivable for the whole open amount). The receivable and the invoice become `written_off` with nothing outstanding. The requester cannot approve their own request. One transaction.',
						permission: ['ar_write_off:approve'],
						params: invoiceParamSchema,
						response: receivableOpenItemSchema,
						successDescription: 'The written-off receivable',
						errors: {
							403: 'The caller requested this write-off (`accounting.writeOffSelfApproval`); shown with the guard 403',
							404: 'No accounting period exists for today (`accounting.periodNotFound`)',
							409: 'No request is pending (`accounting.writeOffNotRequested`), the receivable is no longer open (`accounting.writeOffNotAllowed`), or the period is closed (`accounting.periodLocked`)',
							422: POSTING_ERRORS[422],
						},
					}),
				},
			)
			/* ---------------- gateway settlement (ERP-0139) ---------------- */
			.post(
				'/gateway-settlements',
				async ({ body, erp, status }) =>
					status(201, created(await settlements.record(ctxOf(erp), gatewaySettlementSchema.parse(body)))),
				{
					erp: { permission: ['cash_bank:create'] },
					detail: routeDoc({
						summary: 'Record a payment gateway payout',
						description:
							'Records the payout of an online payment provider: a cash/bank movement in for the net amount (gross minus fee) against gateway clearing, and, when there is a fee, a journal Dr gateway fees / Cr gateway clearing. The clearing balance left is what still awaits settlement. One transaction.',
						permission: ['cash_bank:create'],
						body: gatewaySettlementSchema,
						response: gatewaySettlementResultSchema,
						status: 201,
						successDescription: 'The recorded movement with the net and the fee',
						errors: {
							404: CASH_ACCOUNT_ERRORS[404],
							409: CASH_ACCOUNT_ERRORS[409],
							422: 'Gross is not positive or not larger than the fee (`accounting.gatewaySettlementAmount`), the account is inactive (`accounting.cashBankAccountInactive`) or has no ledger link (`accounting.cashBankLinkRequired`), or a posting rule is missing (`accounting.postingRuleNotFound`)',
						},
					}),
				},
			)
			/* ---------------- tax postings (ERP-0140) ---------------- */
			.post(
				'/tax/ppn-settlements',
				async ({ body, erp }) => {
					const { year, month } = ppnSettlementSchema.parse(body);
					return ok(await taxLedger.settlePpn(ctxOf(erp), year, month));
				},
				{
					erp: { permission: ['journal:post'] },
					detail: routeDoc({
						summary: 'Settle the PPN of a month',
						description:
							"Moves the month's PPN movement out of the output and input accounts (Dr PPN output / Cr PPN input) and books the difference to Utang PPN, or to PPN Lebih Bayar when input exceeds output. The journal is dated the last day of the accounting period and the figures come from the general ledger. Idempotent per month: a settled month answers with its existing journal (`journalEntryId`) and the figures it posted. A month without PPN movement posts nothing (`journalEntryId` null). PPN booked after settlement needs a reversal and a new settlement.",
						permission: ['journal:post'],
						body: ppnSettlementSchema,
						response: ppnSettlementResultSchema,
						errors: {
							404: 'No accounting period exists for that month (`accounting.periodNotFound`)',
							409: POSTING_ERRORS[409],
							422: POSTING_ERRORS[422],
						},
					}),
				},
			)
			.post(
				'/tax/payments',
				async ({ body, erp, status }) => status(201, created(await taxLedger.payTax(ctxOf(erp), taxPaymentSchema.parse(body)))),
				{
					erp: { permission: ['cash_bank:create'] },
					detail: routeDoc({
						summary: 'Pay the tax of a period',
						description:
							'Pays the tax of one period recap to the state from a cash/bank account (ERP-0140, linked to the recap by ERP-0259). In one transaction the Tax module checks the recap and records the deposit, the liability account follows the tax kind through the posting rules, and a cash/bank movement out is posted and linked to the deposit. A deposit may be partial (the amount is 1 up to what is still owed: tax amount plus live corrections minus posted deposits); when it settles the period, our withholdings (`withheld_by_us`) of that tax code and period that are recorded or verified become paid (`taxPayment.withholdingsPaid`). Cancel it with `POST /finance/tax/payments/{id}/reverse`.',
						permission: ['cash_bank:create'],
						body: taxPaymentSchema,
						response: taxPaymentResultSchema,
						status: 201,
						successDescription: 'The cash/bank movement of the payment, with the deposit recorded for the recap',
						errors: {
							404: 'The tax record does not exist (`accounting.taxRecordNotFound`), the cash/bank account does not exist (`accounting.cashBankAccountNotFound`), or no accounting period exists for the date (`accounting.periodNotFound`)',
							409: 'The recap is still a draft (`accounting.taxPaymentRecordNotPayable`), its tax kind is not paid to the state (`accounting.taxPaymentKindNotPayable`), or the accounting period of the date is closed (`accounting.periodLocked`)',
							422: 'The amount is not positive (`accounting.taxPaymentAmount`) or more than the remaining tax of the period (`accounting.taxPaymentExceedsRemaining`), the account is inactive (`accounting.cashBankAccountInactive`), has no ledger link (`accounting.cashBankLinkRequired`) or too little balance (`accounting.cashBankInsufficientFunds`), or a posting rule is missing (`accounting.postingRuleNotFound`)',
						},
					}),
				},
			)
			.post(
				'/tax/payments/:id/reverse',
				async ({ params, body, erp }) =>
					ok(
						await taxLedger.reverseTaxPayment(
							ctxOf(erp),
							taxPaymentParamSchema.parse(params).id,
							taxPaymentReverseSchema.parse(body).reason,
						),
					),
				{
					erp: { permission: ['cash_bank:reverse'] },
					detail: routeDoc({
						summary: 'Cancel a tax payment',
						description:
							'Cancels a tax deposit with a reason (ERP-0259). In one transaction the Tax module flips the deposit to reversed, so the period is owed again, our withholdings of that tax code and period that were paid go back to verified (`withholdingsReopened`), and the cash/bank movement is reversed with its journal mirror and audit row (M09-16). `cashBankTransactionId` is null when the deposit never got a movement.',
						permission: ['cash_bank:reverse'],
						params: taxPaymentParamSchema,
						body: taxPaymentReverseSchema,
						response: taxPaymentReversalSchema,
						errors: {
							404: 'The tax payment does not exist (`accounting.taxPaymentNotFound`) or its cash/bank movement does not (`accounting.cashBankTransactionNotFound`)',
							409: 'The payment is already cancelled (`accounting.taxPaymentAlreadyReversed`), or its movement is already cancelled (`accounting.cashBankTransactionAlreadyReversed`) or not posted (`accounting.cashBankTransactionNotPosted`), or the accounting period is closed (`accounting.periodLocked`)',
							422: 'The reason is shorter than 10 or longer than 500 characters (`accounting.cashBankReversalReasonRequired`)',
						},
					}),
				},
			)
			.post(
				'/payroll/payments',
				async ({ body, erp, status }) =>
					status(201, created(await taxLedger.payPayroll(ctxOf(erp), payrollPaymentSchema.parse(body)))),
				{
					erp: { permission: ['payroll_payment:execute'] },
					detail: routeDoc({
						summary: 'Pay salaries or BPJS',
						description:
							'Pays the salary payable (net) or the BPJS payable (both shares) from a cash/bank account: a cash/bank movement out against the liability account of the posting rule for the role (ERP-0138). The account must hold enough balance.',
						permission: ['payroll_payment:execute'],
						body: payrollPaymentSchema,
						response: receivableCashMovementSchema,
						status: 201,
						successDescription: 'The cash/bank movement of the payment',
						errors: {
							404: CASH_ACCOUNT_ERRORS[404],
							409: CASH_ACCOUNT_ERRORS[409],
							422: 'The account is inactive (`accounting.cashBankAccountInactive`), has no ledger link (`accounting.cashBankLinkRequired`) or too little balance (`accounting.cashBankInsufficientFunds`), or a posting rule is missing (`accounting.postingRuleNotFound`)',
						},
					}),
				},
			)
			/* ---------------- deferred revenue ---------------- */
			.get(
				'/deferred-revenue',
				async ({ query, erp }) =>
					okPaginated(
						await deferred.list({ organizationId: erp.organizationId, ...deferredListQuerySchema.parse(query) }),
					),
				{
					erp: { permission: ['journal:read'] },
					detail: routeDoc({
						summary: 'List deferred revenue schedules',
						description:
							'Paginated deferred revenue schedules: one per invoice line with a service period, opened when the invoice is issued and amortised straight-line per calendar month.',
						permission: ['journal:read'],
						query: deferredListQuerySchema,
						response: receivableDeferredScheduleSchema,
						paginated: true,
					}),
				},
			)
			.post(
				'/deferred-revenue/run',
				async ({ body, erp }) => {
					const { year, month } = deferredRunSchema.parse(body);
					return ok(await deferred.runMonth(ctxOf(erp), year, month));
				},
				{
					erp: { permission: ['journal:post'] },
					detail: routeDoc({
						summary: 'Amortise deferred revenue',
						description:
							'Catches every due schedule up through the month: one journal per schedule and month (Dr deferred revenue / Cr revenue with the line product-category discriminator), dated the last day of that month. Idempotent per schedule and month. Each month is its own transaction: when a month falls in a period that is no longer open the run stops with an error and the months already posted stay posted. The last month of a schedule completes it.',
						permission: ['journal:post'],
						body: deferredRunSchema,
						response: deferredRevenueRunResultSchema,
						successDescription: 'What the run recognised',
						errors: {
							404: POSTING_ERRORS[404],
							409: POSTING_ERRORS[409],
							422: POSTING_ERRORS[422],
						},
					}),
				},
			);
	}
}
