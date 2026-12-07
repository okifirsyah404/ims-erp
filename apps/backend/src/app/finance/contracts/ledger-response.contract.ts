import { z } from 'zod';
import {
	ACCOUNT_TYPES,
	ACCOUNTING_PERIOD_STATUSES,
	BANK_RECONCILIATION_STATUSES,
	CASH_BANK_ACCOUNT_TYPES,
	CASH_FLOW_CATEGORIES,
	JOURNAL_ENTRY_STATUSES,
	JOURNAL_SOURCE_MODULES,
	NORMAL_BALANCES,
	REPORT_ARCHIVE_TYPES,
	SUPPLIER_BILL_STATUSES,
} from '@drizzle/schemas/finance.schema';
import { PO_VAT_MODES, PURCHASE_ORDER_STATUSES } from '@drizzle/schemas/procurement.schema';
import { docDate, docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { AGING_BUCKETS } from './payment.contract';

/**
 * Response bodies of the general ledger routes (`ledger.controller.ts` and
 * `finance-operations.controller.ts`) as `/docs` publishes them.
 *
 * @remarks
 * They describe what the services return (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controllers check each against the service's return
 * type with `AssertDoc<DocFits<…>>`. Nothing here validates a response.
 */

const orgField = z.string().nullable().describe('Owning organization');
const createdAt = docTimestamp('When the row was created');
const updatedAt = docTimestamp('When the row was last changed');
const deletedAt = docTimestamp('Soft-delete marker; null while the row is live').nullable();

/* ----------------------------- chart of accounts ----------------------------- */

/** A row of `finance.chart_of_accounts`. */
export const ledgerAccountSchema = z
	.object({
		id: docId('Account id'),
		organizationId: orgField,
		code: z.string().describe('Account code, unique per organization and immutable'),
		name: z.string(),
		accountType: docEnum(ACCOUNT_TYPES),
		normalBalance: docEnum(NORMAL_BALANCES, 'Side on which the account normally grows'),
		parentAccountId: docId('Parent account in the chart').nullable(),
		level: z.number().int().describe('Depth in the chart: 1 for a top-level account'),
		isPostable: z.boolean().describe('Journal lines may only post to postable accounts'),
		isSystem: z.boolean().describe('A system account is used by the posting rules and is never deactivated'),
		isActive: z.boolean().describe('Inactive accounts accept no new postings'),
		cashFlowCategory: docEnum(CASH_FLOW_CATEGORIES, 'Cash flow statement section the account counts in').nullable(),
		description: z.string().nullable(),
		createdAt,
		updatedAt,
		deletedAt,
	})
	.describe('A chart-of-accounts row')
	.meta({ id: 'LedgerAccount' });

/* ----------------------------- accounting periods ----------------------------- */

/** A row of `finance.accounting_periods`: one calendar month. */
export const periodRecordSchema = z
	.object({
		id: docId('Period id'),
		organizationId: orgField,
		code: z.string().describe('`YYYY-MM`'),
		periodYear: z.number().int(),
		periodMonth: z.number().int().describe('1 to 12'),
		startDate: docDate('First day of the month'),
		endDate: docDate('Last day of the month'),
		status: docEnum(ACCOUNTING_PERIOD_STATUSES, '`open` accepts postings, `closed` only adjusting manual entries, `locked` nothing'),
		closedBy: docUserId('User who closed it').nullable(),
		closedAt: docTimestamp().nullable(),
		reopenedBy: docUserId('User who last reopened it').nullable(),
		reopenedAt: docTimestamp().nullable(),
		createdAt,
		updatedAt,
		deletedAt,
	})
	.describe('An accounting period (one month)')
	.meta({ id: 'PeriodRecord' });

/* ----------------------------- journal ----------------------------- */

const journalEntryShape = {
	id: docId('Journal entry id'),
	organizationId: orgField,
	code: z.string().nullable().describe('Journal number, assigned when the entry is posted; null while draft, submitted or void'),
	accountingPeriodId: docId('Period the entry date falls in'),
	entryDate: docDate('Posting date; selects the accounting period'),
	description: z.string().nullable(),
	sourceType: z.string().nullable().describe('Kind of document behind the entry; `manual` for finance entries'),
	sourceId: z.string().nullable().describe('Id of the source document'),
	idempotencyKey: z.string().nullable().describe('Posting idempotency key; a replayed post returns the original entry'),
	sourceModule: docEnum(JOURNAL_SOURCE_MODULES, 'Module that produced the entry'),
	eventType: z.string().nullable().describe('Business event behind an automatic entry, e.g. `sale.invoice_issued`'),
	isAdjusting: z.boolean().describe('Adjusting entry: the only manual kind a soft-closed period accepts'),
	status: docEnum(
		JOURNAL_ENTRY_STATUSES,
		'Manual flow `draft → submitted → approved/posted`; `reversed` once a mirror entry cancelled it; `void` when discarded before posting',
	),
	totalDebit: docMoney(),
	totalCredit: docMoney('Always equal to `totalDebit`'),
	currencyCode: z.string().describe('Always `IDR`'),
	preparedBy: docUserId('Maker of a manual entry').nullable(),
	submittedAt: docTimestamp().nullable(),
	approvedBy: docUserId('Checker of a manual entry').nullable(),
	approvedAt: docTimestamp().nullable(),
	postedBy: docUserId().nullable(),
	postedAt: docTimestamp().nullable(),
	reversedByEntryId: docId('Mirror entry that reversed this one').nullable(),
	reversesEntryId: docId('On a reversal: the original entry it mirrors').nullable(),
	createdAt,
	updatedAt,
	deletedAt,
};

/** A row of `finance.journal_entries`. */
export const journalEntrySchema = z.object(journalEntryShape).describe('A journal entry header').meta({ id: 'JournalEntry' });

/** A row of `finance.journal_lines`. */
export const journalLineSchema = z
	.object({
		id: docId('Line id'),
		organizationId: orgField,
		journalEntryId: docId('Owning journal entry'),
		lineNo: z.number().int().describe('Position in the entry, from 1'),
		accountId: docId('Account posted to'),
		debit: docMoney('Debit amount; 0 on a credit line'),
		credit: docMoney('Credit amount; 0 on a debit line'),
		currencyCode: z.string().describe('Always `IDR`'),
		description: z.string().nullable(),
		costCenterId: docId('Cost centre').nullable(),
		projectId: docId('Project the line is booked to').nullable(),
		partyType: z.string().nullable().describe('Kind of counterparty, e.g. `supplier`'),
		partyId: z.string().nullable().describe('Id of the counterparty'),
		itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036); null for a line without a catalog item'),
		itemId: z.string().nullable().describe('Catalog item id of `itemType`; null for a line without a catalog item'),
		createdAt,
		updatedAt,
		deletedAt,
	})
	.describe('A journal line: exactly one of debit or credit is above 0')
	.meta({ id: 'JournalLine' });

/** `data` of the journal routes that return an entry with its lines. */
export const journalEntryDetailSchema = z
	.object({ ...journalEntryShape, lines: z.array(journalLineSchema).describe('Lines in `lineNo` order') })
	.describe('A journal entry with its lines')
	.meta({ id: 'JournalEntryDetail' });

/** `data` of the reversal: the mirror entry and what was posted. */
export const journalPostingResultSchema = z
	.object({
		entry: journalEntrySchema,
		lines: z.array(journalLineSchema),
		replayed: z.boolean().describe('True when an identical posted entry already existed and was returned instead'),
	})
	.describe('The new, posted mirror entry with its lines (debit and credit swapped)');

/* ----------------------------- opening balances ----------------------------- */

/** A row of `finance.opening_balances`. */
export const ledgerOpeningBalanceSchema = z
	.object({
		id: docId('Row id'),
		organizationId: orgField,
		accountId: docId('Account the opening balance belongs to'),
		asOfDate: docDate('Cutover date of the balance'),
		debitBalance: docMoney(),
		creditBalance: docMoney(),
		currencyCode: z.string().describe('Always `IDR`'),
		description: z.string().nullable(),
		postedAt: docTimestamp('When the batch was posted; null while the row is a draft').nullable(),
		createdAt,
		updatedAt,
		deletedAt,
	})
	.describe('An opening-balance row (draft until the batch is posted)')
	.meta({ id: 'LedgerOpeningBalance' });

/** `data` of `POST /finance/ledger/opening-balances/post`. */
export const openingBalancePostResultSchema = z.object({
	entryId: docId('The one journal entry the batch was posted as'),
	rows: z.number().int().describe('Number of rows stamped as posted'),
});

const rowErrorSchema = z.object({
	row: z.number().int().describe('Spreadsheet row number'),
	code: z.string().describe('Error code, translated by the web admin'),
	value: z.string().describe('The offending cell value'),
});

/** `data` of `POST /finance/ledger/accounts/import`. */
export const accountImportResultSchema = z.object({
	imported: z.number().int().describe('Accounts created; 0 when any row has an error'),
	errors: z.array(rowErrorSchema).describe('Row errors; when not empty nothing was imported'),
});

/** `data` of `POST /finance/ledger/opening-balances/import`. */
export const openingBalanceImportResultSchema = z.object({
	imported: z.number().int().describe('Draft rows written; 0 when any row has an error'),
	errors: z.array(rowErrorSchema).describe('Row errors; when not empty nothing was imported'),
	totalDebit: docMoney('Sum of the debit column of the valid rows'),
	totalCredit: docMoney('Sum of the credit column of the valid rows'),
});

/** A row of `finance.opening_subledger_items`: one open AR invoice or AP bill at cutover. */
export const ledgerOpeningSubledgerItemSchema = z
	.object({
		id: docId('Row id'),
		organizationId: orgField,
		ledger: z.enum(['ar', 'ap']).describe('`ar` open invoice, `ap` open supplier bill'),
		customerId: docId('Customer (AR rows)').nullable(),
		supplierCompanyId: docId('Supplier company (AP rows)').nullable(),
		partyCode: z.string().describe('Customer or supplier code as imported'),
		partyName: z.string(),
		documentNumber: z.string().describe('Number of the open document'),
		documentDate: docDate(),
		dueDate: docDate().nullable(),
		amount: docMoney('Open amount at cutover'),
		currencyCode: z.string().describe('Always `IDR`'),
		asOfDate: docDate('Cutover date'),
		arOpenItemId: docId('Open item created when the batch was posted (AR)').nullable(),
		supplierBillId: docId('Supplier bill created when the batch was posted (AP)').nullable(),
		apOpenItemId: docId('Open item created when the batch was posted (AP)').nullable(),
		postedAt: docTimestamp('Null while the row is a draft').nullable(),
		createdBy: docUserId('User who imported it').nullable(),
		createdAt,
		updatedAt,
		deletedAt,
	})
	.describe('An AR/AP opening detail row')
	.meta({ id: 'LedgerOpeningSubledgerItem' });

/** `data` of `GET /finance/ledger/opening-balances/subledger`. */
export const openingSubledgerSummarySchema = z.object({
	ledgers: z
		.array(
			z.object({
				ledger: z.enum(['ar', 'ap']),
				items: z.number().int().describe('Draft rows'),
				total: docMoney('Draft total of the ledger'),
				controlAccountId: docId('Control account found through the `receivable` / `payable` posting rule').nullable(),
				control: docMoney('Draft opening amount of the control account (sign: AR debit, AP credit)'),
				tied: z.boolean().describe('Whether `total` equals `control`; the batch cannot post while one ledger is untied'),
				posted: z.number().int().describe('Rows already posted'),
			}),
		)
		.describe('One tie-out per ledger: AR then AP'),
	items: z.array(ledgerOpeningSubledgerItemSchema),
});

/** `data` of `POST /finance/ledger/opening-balances/subledger/import`. */
export const openingSubledgerImportResultSchema = z.object({
	imported: z.number().int().describe('Rows written; 0 when any row has an error'),
	total: docMoney('Sum of the valid rows'),
	errors: z.array(rowErrorSchema).describe('Row errors; when not empty nothing was imported'),
});

/** `data` of `POST /finance/ledger/opening-balances/subledger/discard`. */
export const openingSubledgerDiscardResultSchema = z.object({ removed: z.number().int().describe('Draft rows discarded') });

/* ----------------------------- cash / bank ----------------------------- */

const cashAccountShape = {
	id: docId('Cash/bank account id'),
	organizationId: orgField,
	code: z.string(),
	name: z.string(),
	accountType: docEnum(CASH_BANK_ACCOUNT_TYPES),
	bankName: z.string().nullable(),
	bankCode: z.string().nullable(),
	branchName: z.string().nullable(),
	accountNumber: z.string().nullable(),
	accountHolder: z.string().nullable(),
	currencyCode: z.string().describe('Always `IDR`'),
	openingBalance: docMoney('Informational; the ledger is the source of truth'),
	currentBalance: docMoney('Maintained with every posted movement'),
	invoiceUsage: docEnum(['vat', 'non_vat'], 'Invoices of this kind print the account; null = never printed').nullable(),
	statementMapping: z.record(z.string(), z.unknown()).nullable().describe('Bank statement CSV layout (see the statement mapping route); null until mapped'),
	isPrimary: z.boolean().describe('Primary account of its invoice usage'),
	isActive: z.boolean(),
	employeeId: docId('Employee whose salary payee account this is; null on company accounts').nullable(),
	createdAt,
	updatedAt,
	deletedAt,
};

/** A row of `finance.cash_bank_accounts`. */
export const cashAccountSchema = z.object(cashAccountShape).describe('A cash or bank account').meta({ id: 'CashAccount' });

/** A cash/bank account with its general-ledger link (the list). */
export const cashAccountWithLinkSchema = z
	.object({ ...cashAccountShape, glAccountId: docId('Chart-of-accounts row it posts to; null when never linked').nullable() })
	.describe('A cash or bank account with its general-ledger link')
	.meta({ id: 'CashAccountWithLink' });

/** A row of `finance.cash_bank_transactions`. */
export const cashMovementSchema = z
	.object({
		id: docId('Movement id'),
		organizationId: orgField,
		code: z.string().describe('Movement number'),
		cashBankAccountId: docId('Account the money moved on'),
		transactionDate: docDate(),
		direction: docEnum(['in', 'out']),
		amount: docMoney('Always positive; the direction tells the sign'),
		currencyCode: z.string().describe('Always `IDR`'),
		sourceType: z.string().nullable().describe('Document that produced it; `cash_bank_transaction` for a manual movement, `cash_transfer` for a transfer'),
		sourceId: z.string().nullable(),
		description: z.string().nullable(),
		referenceNumber: z.string().nullable(),
		status: docEnum(['draft', 'posted', 'reversed']),
		balanceAfter: docMoney('Account balance after this movement'),
		postedBy: docUserId().nullable(),
		postedAt: docTimestamp().nullable(),
		reversalReason: z.string().nullable().describe('Why it was cancelled; set once reversed'),
		reversedBy: docUserId().nullable(),
		reversedAt: docTimestamp().nullable(),
		createdAt,
		updatedAt,
		deletedAt,
	})
	.describe('A cash/bank movement')
	.meta({ id: 'CashMovement' });

/** `data` of `POST /finance/cash-banks/transfers`. */
export const cashTransferResultSchema = z
	.object({
		transferId: z.string().describe('`source_id` shared by both movements and the journal'),
		out: cashMovementSchema,
		in: cashMovementSchema,
	})
	.describe('`out` is the outgoing movement on the source account, `in` the incoming one on the destination');

/** `data` of `GET /finance/cash-banks/transactions/summary`. */
export const cashSummarySchema = z.object({
	from: docDate(),
	to: docDate(),
	groupBy: z.enum(['month', 'day']),
	totalIn: docMoney('Posted inflows in the window'),
	totalOut: docMoney('Posted outflows in the window (positive)'),
	net: docMoney('`totalIn` minus `totalOut`'),
	buckets: z
		.array(
			z.object({
				period: z.string().describe('`YYYY-MM` for month buckets, `YYYY-MM-DD` for day buckets'),
				totalIn: docMoney(),
				totalOut: docMoney(),
			}),
		)
		.describe('Zero-filled: one entry per month or day of the window'),
});

/* ----------------------------- bank reconciliation ----------------------------- */

/** A row of `finance.bank_reconciliations`. */
export const ledgerBankReconciliationSchema = z
	.object({
		id: docId('Reconciliation id'),
		organizationId: orgField,
		code: z.string().describe('Reconciliation number'),
		cashBankAccountId: docId('Account being reconciled'),
		reconciliationDate: docDate('Statement date'),
		statementBalance: docMoney('Closing balance printed on the bank statement'),
		bookBalance: docMoney('Book balance: snapshot of the account when drafted, recomputed as of the statement date on reconcile'),
		difference: docMoney('`statementBalance` minus `bookBalance`; must be 0 to reconcile'),
		status: docEnum(BANK_RECONCILIATION_STATUSES, '`draft → in_progress → reconciled → closed`'),
		reconciledBy: docUserId().nullable(),
		reconciledAt: docTimestamp().nullable(),
		notes: z.string().nullable(),
		createdAt,
		updatedAt,
		deletedAt,
	})
	.describe('A bank reconciliation')
	.meta({ id: 'LedgerBankReconciliation' });

/** A row of `finance.bank_reconciliation_items`: one statement line. */
export const ledgerReconciliationItemSchema = z
	.object({
		id: docId('Statement line id'),
		organizationId: orgField,
		bankReconciliationId: docId('Owning reconciliation'),
		cashBankTransactionId: docId('Book movement the line is matched to').nullable(),
		statementReference: z.string().nullable(),
		statementAmount: docMoney('Always positive on imported lines; the direction tells the sign').nullable(),
		statementDate: docDate().nullable(),
		description: z.string().nullable(),
		direction: z.enum(['in', 'out']).nullable(),
		matchMethod: z.enum(['auto', 'manual', 'created']).nullable().describe('How the line was matched'),
		isMatched: z.boolean(),
		notes: z.string().nullable(),
		createdAt,
		updatedAt,
		deletedAt,
	})
	.describe('A statement line of a bank reconciliation')
	.meta({ id: 'LedgerReconciliationItem' });

/** `data` of `GET /finance/reconciliations/:id`: the reconciliation with its statement lines. */
export const ledgerBankReconciliationDetailSchema = ledgerBankReconciliationSchema.extend({
	items: z.array(ledgerReconciliationItemSchema),
});

/** `data` of `POST /finance/reconciliations/:id/statement`. */
export const statementImportResultSchema = z.object({
	imported: z.number().int().describe('Lines added'),
	skipped: z.number().int().describe('Lines already present (same date, direction, amount and text), skipped'),
	errors: z.array(rowErrorSchema).describe('Row errors; when not empty nothing was imported'),
});

/** `data` of `POST /finance/reconciliations/:id/auto-match`. */
export const autoMatchResultSchema = z.object({
	matched: z.number().int().describe('Statement lines matched to a book movement'),
	unmatched: z.number().int().describe('Statement lines still open'),
});

/* ----------------------------- supplier bills ----------------------------- */

const supplierBillShape = {
	id: docId('Bill id'),
	organizationId: orgField,
	code: z.string().describe('Bill number'),
	supplierCompanyId: docId('Supplier company').nullable(),
	purchaseOrderId: docId('Purchase order the bill was made from').nullable(),
	supplierInvoiceNumber: z.string().nullable().describe("The supplier's own invoice number"),
	billDate: docDate().nullable(),
	dueDate: docDate().nullable(),
	subtotal: docMoney('Tax base'),
	taxTotal: docMoney(),
	grandTotal: docMoney('`subtotal` plus `taxTotal`'),
	paidTotal: docMoney(),
	outstandingTotal: docMoney('0 while a draft; set when recorded'),
	currencyCode: z.string().describe('Always `IDR`'),
	status: docEnum(SUPPLIER_BILL_STATUSES, '`draft → approved → partially_paid → paid`; `void` for a cancelled draft'),
	expenseAccountId: docId('Expense account of the non-stock part; null = the posting rule decides').nullable(),
	approvedBy: docUserId('User who recorded the bill').nullable(),
	approvedAt: docTimestamp().nullable(),
	createdAt,
	updatedAt,
	deletedAt,
};

/** A row of `finance.supplier_bills`. */
export const ledgerSupplierBillSchema = z.object(supplierBillShape).describe('A supplier bill').meta({ id: 'LedgerSupplierBill' });

/** A row of `finance.supplier_bill_items`. */
export const ledgerSupplierBillItemSchema = z
	.object({
		id: docId('Line id'),
		organizationId: orgField,
		supplierBillId: docId('Owning bill'),
		purchaseOrderItemId: docId('Purchase order line billed').nullable(),
		itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036); null for a line without a catalog item'),
		itemId: z.string().nullable().describe('Catalog item id of `itemType`; null for a line without a catalog item'),
		name: z.string(),
		unit: z.string(),
		quantity: z.string().describe('Decimal string with three decimals'),
		unitPrice: docMoney('Ex-VAT unit price'),
		lineTotal: docMoney(),
		taxBase: docMoney(),
		isStock: z.boolean().describe('Stock line: clears GR/IR when the bill is recorded'),
		grirAmount: docMoney('GR/IR value of the units at the receipt cost'),
		sortOrder: z.number().int(),
		createdAt,
		updatedAt,
		deletedAt,
	})
	.describe('A supplier bill line')
	.meta({ id: 'LedgerSupplierBillItem' });

/** `data` of the routes that return a bill with its lines. */
export const ledgerSupplierBillDetailSchema = z
	.object({ ...supplierBillShape, items: z.array(ledgerSupplierBillItemSchema) })
	.describe('A supplier bill with its lines')
	.meta({ id: 'LedgerSupplierBillDetail' });

/** `data` of `GET /finance/supplier-bills/billable-orders`. */
export const billableOrderSchema = z
	.object({
		id: docId('Purchase order id'),
		code: z.string().nullable(),
		subject: z.string(),
		status: z.enum(PURCHASE_ORDER_STATUSES),
		supplierCompanyId: docId(),
		supplierName: z.string(),
		vatMode: z.enum(PO_VAT_MODES).describe('`none`, `included` in the unit prices or `added` on top'),
		vatRateBps: z.number().int().describe('VAT rate in basis points (1100 = 11%)'),
		lines: z.array(
			z.object({
				id: docId('Purchase order line id (what a bill line refers to)'),
				itemType: z.string().nullable().describe('Catalog item type of the order line (`product`, `component`, `material`; ADR-0036)'),
				itemId: docId().describe('Catalog item of the order line (ADR-0036)').nullable(),
				sku: z.string(),
				name: z.string(),
				unit: z.string(),
				unitPrice: docMoney(),
				quantityReceived: z.string().describe('Received quantity, decimal string'),
				isStock: z.boolean(),
				receivedUnitCost: docMoney('Ex-VAT unit cost the receipts valued the units at'),
				quantityBilled: z.string().describe('Quantity already on live bills, three decimals'),
				quantityBillable: z.string().describe('Received minus billed, three decimals; never negative'),
			}),
		),
	})
	.describe('A purchase order with received goods that can still be billed');

/* ----------------------------- aging ----------------------------- */

const agingBucketsSchema = z
	.object({
		current: docMoney('Not yet due'),
		d1_30: docMoney('1-30 days past due'),
		d31_60: docMoney('31-60 days past due'),
		d61_90: docMoney('61-90 days past due'),
		d90plus: docMoney('Over 90 days past due'),
	})
	.describe('Outstanding amount per bucket');

const agingEnvelope = {
	asOfDate: docDate('Date the aging is computed as of (today when not given)'),
	buckets: z.array(docEnum(AGING_BUCKETS)).describe('The bucket names, in order'),
	grandTotal: docMoney('Outstanding amount of all rows'),
};

/** `data` of `GET /finance/ar/aging`. */
export const arAgingSchema = z.object({
	...agingEnvelope,
	rows: z.array(
		z.object({
			customerId: docId('Customer; null for an item without one').nullable(),
			customerCode: z.string().nullable().describe('Customer code; null without a customer or when it is deleted'),
			customerName: z.string().nullable().describe('Customer name; null without a customer or when it is deleted'),
			buckets: agingBucketsSchema,
			total: docMoney(),
		}),
	),
});

/** `data` of `GET /finance/ap/aging`. */
export const apAgingSchema = z.object({
	...agingEnvelope,
	rows: z.array(
		z.object({
			supplierCompanyId: docId('Supplier company; null for an item without one').nullable(),
			buckets: agingBucketsSchema,
			total: docMoney(),
		}),
	),
});

/* ----------------------------- financial reports ----------------------------- */

/** One account line of the profit and loss and the balance sheet. */
export const ledgerReportLineSchema = z
	.object({
		accountId: docId(),
		code: z.string(),
		name: z.string(),
		accountType: docEnum(ACCOUNT_TYPES),
		amount: docMoney('Along the account normal side: positive grows the account'),
	})
	.meta({ id: 'LedgerReportLine' });

/** `data` of `GET /finance/reports/profit-and-loss`. */
export const profitAndLossSchema = z.object({
	startDate: docDate(),
	endDate: docDate(),
	revenue: z.array(ledgerReportLineSchema),
	expenses: z.array(ledgerReportLineSchema),
	totalRevenue: docMoney(),
	totalExpenses: docMoney(),
	netIncome: docMoney('`totalRevenue` minus `totalExpenses`'),
});

/** `data` of `GET /finance/reports/balance-sheet`. */
export const balanceSheetSchema = z.object({
	asOfDate: docDate(),
	assets: z.array(ledgerReportLineSchema),
	liabilities: z.array(ledgerReportLineSchema),
	equity: z.array(ledgerReportLineSchema),
	totalAssets: docMoney(),
	totalLiabilities: docMoney(),
	totalEquity: docMoney('Includes the current earnings not yet closed into equity'),
	unexplained: docMoney('Assets minus liabilities and equity; 0 when the books balance'),
});

const cashFlowEntrySchema = z.object({
	accountId: docId(),
	code: z.string(),
	name: z.string(),
	cashFlowCategory: docEnum(CASH_FLOW_CATEGORIES),
	amount: docMoney('Cash moved through this counterpart account; negative is cash out'),
});

/** `data` of `GET /finance/reports/cash-flow`. */
export const cashFlowSchema = z.object({
	startDate: docDate(),
	endDate: docDate(),
	operating: z.array(cashFlowEntrySchema),
	investing: z.array(cashFlowEntrySchema),
	financing: z.array(cashFlowEntrySchema),
	netOperating: docMoney(),
	netInvesting: docMoney(),
	netFinancing: docMoney(),
	netChangeInCash: docMoney('Sum of the three sections'),
});

const trialBalanceColumns = {
	openingDebit: docMoney('Balance before the range, debit column'),
	openingCredit: docMoney('Balance before the range, credit column'),
	periodDebit: docMoney('Debits in the range'),
	periodCredit: docMoney('Credits in the range'),
	closingDebit: docMoney('Balance at the end of the range, debit column'),
	closingCredit: docMoney('Balance at the end of the range, credit column'),
};

/** `data` of `GET /finance/reports/trial-balance`. */
export const trialBalanceSchema = z.object({
	startDate: docDate(),
	endDate: docDate(),
	rows: z
		.array(
			z.object({
				accountId: docId(),
				code: z.string(),
				name: z.string(),
				accountType: docEnum(ACCOUNT_TYPES),
				normalBalance: docEnum(NORMAL_BALANCES),
				...trialBalanceColumns,
			}),
		)
		.describe('Accounts with opening or movement, ordered by code'),
	totals: z.object(trialBalanceColumns).describe('Column totals of all rows'),
	balanced: z.boolean().describe('True when closing debits equal closing credits and period debits equal period credits'),
});

/** `data` of `GET /finance/reports/general-ledger`. */
export const generalLedgerSchema = z.object({
	account: z.object({ id: docId(), code: z.string(), name: z.string(), normalBalance: docEnum(NORMAL_BALANCES) }),
	startDate: docDate(),
	endDate: docDate(),
	openingBalance: docMoney('Balance before the range, on the account normal side'),
	lines: z.array(
		z.object({
			entryId: docId('Journal entry'),
			entryCode: z.string().nullable(),
			entryDate: docDate(),
			sourceModule: z.string(),
			sourceType: z.string().nullable(),
			description: z.string().nullable().describe('The line description, else the entry description'),
			debit: docMoney(),
			credit: docMoney(),
			balance: docMoney('Running balance on the account normal side after this line'),
		}),
	),
	totalDebit: docMoney(),
	totalCredit: docMoney(),
	closingBalance: docMoney(),
});

/* ----------------------------- report archive and close ----------------------------- */

/** A row of `finance.report_archives`: one frozen statement of a month. */
export const ledgerReportArchiveSchema = z
	.object({
		id: docId('Archive id'),
		organizationId: orgField,
		periodYear: z.number().int(),
		periodMonth: z.number().int().describe('1 to 12'),
		reportType: docEnum(REPORT_ARCHIVE_TYPES),
		payload: z.unknown().describe('The statement exactly as its report route returned it when archived (shape depends on `reportType`)'),
		generatedBy: docUserId().nullable(),
		generatedAt: docTimestamp('When it was frozen'),
		createdAt,
		updatedAt,
		deletedAt,
	})
	.describe('An archived monthly statement')
	.meta({ id: 'LedgerReportArchive' });

/** `data` of `GET /finance/close/checklist`. */
export const closeChecklistSchema = z.object({
	periodYear: z.number().int(),
	periodMonth: z.number().int(),
	startDate: docDate(),
	endDate: docDate(),
	allClear: z.boolean().describe('True when every item passes; advisory, closing does not require it'),
	items: z.array(
		z.object({
			key: z.string().describe('`draft_invoices`, `pending_payments`, `draft_bills`, `open_reconciliations` or `posted_entries`'),
			label: z.string().describe('English description of the check'),
			pass: z.boolean(),
			count: z.number().int().describe('How many documents the check found'),
		}),
	),
});
