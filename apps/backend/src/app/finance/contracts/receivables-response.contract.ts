import { z } from 'zod';
import { docDate, docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the receivable routes (credit memos, write-offs, gateway
 * settlements, tax and payroll payments, deferred revenue) as `/docs`
 * publishes them.
 *
 * @remarks
 * They describe what the services return (drizzle rows, JSON-encoded: dates as
 * ISO strings). The controller checks each against the service's return type
 * with `AssertDoc<DocFits<…>>`. Nothing here validates a response.
 */

/** A credit memo row (`finance.credit_memos`). */
export const receivableCreditMemoSchema = z
	.object({
		id: docId('Credit memo id'),
		organizationId: z.string().nullable().describe('Organization that owns the memo'),
		code: z.string().describe('Credit memo number'),
		invoiceId: docId('Invoice the memo credits').nullable(),
		customerId: docId('Customer of that invoice').nullable(),
		memoDate: docDate('Date of the memo; the date of the journal when it is applied').nullable(),
		amount: docMoney('Credited amount including VAT, in IDR minor units'),
		taxAmount: docMoney('VAT part of `amount`, at the invoice VAT ratio (half-up)'),
		currencyCode: z.string().describe('Always `IDR`'),
		reason: z.string().nullable().describe('Why the invoice is credited'),
		status: docEnum(['draft', 'issued', 'applied', 'void'], '`draft` until applied; `applied` once the credit is posted; `void` after voiding. `issued` is allowed by the database but no route sets it'),
		journalEntryId: docId('Journal entry posted when the memo was applied').nullable(),
		createdBy: docUserId().nullable(),
		issuedBy: docUserId('User who applied the memo').nullable(),
		issuedAt: docTimestamp('When the memo was applied').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'ReceivableCreditMemo' })
	.describe('A credit memo against an invoice');

/** A receivable (`finance.ar_open_items`): what a customer still owes on one invoice. */
export const receivableOpenItemSchema = z
	.object({
		id: docId('Receivable (open item) id'),
		organizationId: z.string().nullable().describe('Organization that owns the receivable'),
		invoiceId: docId('Invoice of the receivable').nullable(),
		customerId: docId('Customer who owes it').nullable(),
		invoiceDate: docDate().nullable(),
		dueDate: docDate().nullable(),
		originalAmount: docMoney('Invoice amount net of credit memos and write-offs, in IDR minor units'),
		paidAmount: docMoney('Received so far'),
		outstandingAmount: docMoney('`originalAmount - paidAmount`: what is still owed'),
		adjustedAmount: docMoney('Credit memos plus write-offs taken off the invoice so far'),
		currencyCode: z.string().describe('Always `IDR`'),
		status: docEnum(['open', 'partially_paid', 'paid', 'written_off', 'void']),
		writeOffReason: z.string().nullable().describe('Reason of the pending or approved write-off'),
		writeOffRequestedBy: docUserId('Maker of the write-off request').nullable(),
		writeOffRequestedAt: docTimestamp('Set while a write-off request is pending or once it was approved; null when none').nullable(),
		writtenOffBy: docUserId('Checker who approved the write-off').nullable(),
		writtenOffAt: docTimestamp().nullable(),
		writeOffEntryId: docId('Journal entry of the write-off').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
	})
	.meta({ id: 'ReceivableOpenItem' })
	.describe('A receivable: the open amount of one invoice');

/** A deferred revenue schedule row (`finance.deferred_revenue_schedules`). */
export const receivableDeferredScheduleSchema = z
	.object({
		id: docId('Schedule id'),
		organizationId: z.string().nullable(),
		invoiceId: docId('Invoice whose line is deferred').nullable(),
		invoiceItemId: docId('Invoice line with the service period').nullable(),
		issueEntryId: docId('Journal entry of the invoice issue').nullable(),
		discriminatorType: z.string().describe('Product-category discriminator stamped on the revenue lines; empty when none'),
		discriminatorValue: z.string().describe('Value of the discriminator; empty when none'),
		totalAmount: docMoney('Amount to recognise over the service period'),
		recognizedAmount: docMoney('Recognised as revenue so far'),
		startDate: docDate('First day of the service period'),
		endDate: docDate('Last day of the service period'),
		recognizedThrough: z.string().nullable().describe('Last month amortised, `YYYY-MM`; null before the first run'),
		status: docEnum(['active', 'completed', 'cancelled'], '`active` until the last month is amortised (`completed`); `cancelled` when the invoice is voided'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'ReceivableDeferredSchedule' })
	.describe('A deferred revenue schedule');

/** A cash/bank movement row (`finance.cash_bank_transactions`) posted by a settlement or a payment. */
export const receivableCashMovementSchema = z
	.object({
		id: docId('Movement id'),
		organizationId: z.string().nullable(),
		code: z.string().describe('Movement number'),
		cashBankAccountId: docId('Cash/bank account the money moved on'),
		transactionDate: docDate(),
		direction: docEnum(['in', 'out']),
		amount: docMoney('Amount moved, in IDR minor units'),
		currencyCode: z.string().describe('Always `IDR`'),
		sourceType: z.string().nullable().describe('What produced the movement (`gateway_settlement`, `tax_payment`, `payroll_payment`)'),
		sourceId: z.string().nullable(),
		description: z.string().nullable(),
		referenceNumber: z.string().nullable().describe('The `reference` the caller gave'),
		status: docEnum(['draft', 'posted', 'reversed'], 'Posted when created by these routes'),
		balanceAfter: docMoney('Balance of the account right after this movement'),
		postedBy: docUserId().nullable(),
		postedAt: docTimestamp().nullable(),
		reversalReason: z.string().nullable(),
		reversedBy: docUserId().nullable(),
		reversedAt: docTimestamp().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'ReceivableCashMovement' })
	.describe('A cash/bank movement');

/** The deposit `POST /finance/tax/payments` records for a period recap (`TRecordedTaxPayment`). */
const taxPaymentRecordedSchema = z
	.object({
		paymentId: docId('The deposit id; use it to cancel the payment'),
		taxRecordCode: z.string().describe('Code of the period recap that was paid'),
		taxCode: z.string().describe('Code of the tax type, e.g. `PPN`, `PPH23`, `PPH4_2`, `PPH21`'),
		taxKind: docEnum(['ppn', 'ppn_output', 'pph'], 'Kind of the tax; only these are paid to the state'),
		periodYear: z.number().int().describe('Year of the period'),
		periodMonth: z.number().int().describe('Month of the period, 1 to 12'),
		remaining: docMoney('What is still owed for the period after this deposit, in minor units'),
		withholdingsPaid: z.number().int().describe('Our withholdings of the period marked paid because this deposit settled it'),
	})
	.describe('The deposit recorded for the period recap');

/** `data` of `POST /finance/tax/payments`: the cash/bank movement plus the recorded deposit. */
export const taxPaymentResultSchema = z
	.object({ ...receivableCashMovementSchema.shape, taxPayment: taxPaymentRecordedSchema })
	.meta({ id: 'ReceivableTaxPaymentResult' })
	.describe('The cash/bank movement of a tax payment, with the deposit recorded for the recap');

/** `data` of `POST /finance/tax/payments/{id}/reverse`. */
export const taxPaymentReversalSchema = z
	.object({
		paymentId: docId('The cancelled deposit'),
		cashBankTransactionId: z.string().nullable().describe('The cash/bank movement reversed with it; null when the deposit never got one'),
		withholdingsReopened: z.number().int().describe('Our withholdings of the period that went back from paid to verified'),
	})
	.describe('Outcome of cancelling a tax payment');
/** `data` of `POST /finance/gateway-settlements`. */
export const gatewaySettlementResultSchema = z
	.object({
		movement: receivableCashMovementSchema.describe('The cash/bank movement for the net payout'),
		net: docMoney('Net payout banked: gross minus fee'),
		fee: docMoney('Provider fee booked to gateway fees (0: no fee journal)'),
	})
	.describe('The recorded gateway settlement');

/** `data` of `POST /finance/tax/ppn-settlements`. */
export const ppnSettlementResultSchema = z
	.object({
		period: z.string().describe('Settled month, `YYYY-MM`'),
		output: docMoney('PPN output of the month (credit movement of the output account)'),
		input: docMoney('PPN input of the month (debit movement of the input account)'),
		net: docMoney('`output - input`: above 0 is PPN to pay (Utang PPN); below 0 is overpaid (PPN Lebih Bayar); 0 is nothing'),
		journalEntryId: docId('Settlement journal; null when the month had no PPN movement').nullable(),
	})
	.describe('The PPN settlement of a month');

/** `data` of `POST /finance/deferred-revenue/run`. */
export const deferredRevenueRunResultSchema = z
	.object({
		month: z.string().describe('Month the run caught up through, `YYYY-MM`'),
		schedules: z.number().int().describe('Schedules that were due'),
		entries: z.number().int().describe('Amortisation journals posted (one per schedule and month with an amount)'),
		amount: docMoney('Total recognised as revenue by this run'),
	})
	.describe('The result of an amortisation run');
