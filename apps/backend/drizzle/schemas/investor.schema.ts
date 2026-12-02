/**
 * Investor module schema — owns the `investor` Postgres schema (ADR-0033, M11-4).
 *
 * @remarks
 * Investors, their agreements (capital, loan, project fund), the money they
 * put in or take out, loan installments, the versioned profit-sharing
 * settings, the profit-sharing periods and per-investor lines, project-fund
 * settlements and the summary reports published to the investor portal.
 *
 * Company-wide: no `organization_id` (single organization, ADR-0031; grill
 * M11-4 G16). Finance keeps no investor data: every journal, cash movement and
 * payment is written through the owning module's contract and referenced here
 * by a plain nullable id (ADR-0014). Money is bigint IDR minor units; business
 * dates are Jakarta `date` strings; percentages are integer basis points.
 */
import {
	unixTimestamp,
	unixTimestampNullable,
} from '@drizzle/datatypes/unix-timestamp';
import { createCodeNumberingTable } from '@shared/numbering/table';
import { sql } from 'drizzle-orm';
import {
	bigint,
	check,
	date,
	index,
	integer,
	pgSchema,
	text,
	uniqueIndex,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core';

export const investorSchema = pgSchema('investor');

/* ------------------------------------------------------------------------ *
 * Vocabularies
 * ------------------------------------------------------------------------ */

export const INVESTOR_STATUSES = ['active', 'inactive'] as const;
export type InvestorStatus = (typeof INVESTOR_STATUSES)[number];

/** IV-2: capital (equity), loan (liability) or project fund (liability + margin share). */
export const AGREEMENT_KINDS = ['capital', 'loan', 'project_fund'] as const;
export type AgreementKind = (typeof AGREEMENT_KINDS)[number];

export const AGREEMENT_STATUSES = ['draft', 'active', 'completed', 'cancelled'] as const;
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];

/** G14: a flat loan returns a yearly percentage or one fixed amount. */
export const LOAN_RETURN_TYPES = ['percent_per_year', 'fixed_amount'] as const;
export type LoanReturnType = (typeof LOAN_RETURN_TYPES)[number];

export const FUND_DIRECTIONS = ['in', 'out'] as const;
export type FundDirection = (typeof FUND_DIRECTIONS)[number];

export const FUND_SOURCES = ['initial', 'portal_request', 'owner_entry'] as const;
export type FundSource = (typeof FUND_SOURCES)[number];

/**
 * G3/G17: `in` submitted → received | rejected | cancelled;
 * `out` submitted → approved → paid | rejected | cancelled.
 */
export const FUND_TRANSACTION_STATUSES = [
	'submitted',
	'approved',
	'received',
	'paid',
	'rejected',
	'cancelled',
] as const;
export type FundTransactionStatus = (typeof FUND_TRANSACTION_STATUSES)[number];

export const LOAN_INSTALLMENT_STATUSES = ['scheduled', 'paid', 'cancelled'] as const;
export type LoanInstallmentStatus = (typeof LOAN_INSTALLMENT_STATUSES)[number];

/** G11: calendar periods; the settings `effective_from` is aligned to them. */
export const PROFIT_SHARING_FREQUENCIES = ['monthly', 'quarterly', 'semiannual', 'annual'] as const;
export type ProfitSharingFrequency = (typeof PROFIT_SHARING_FREQUENCIES)[number];

export const PROFIT_SHARING_PERIOD_STATUSES = ['draft', 'approved', 'paid', 'cancelled'] as const;
export type ProfitSharingPeriodStatus = (typeof PROFIT_SHARING_PERIOD_STATUSES)[number];

export const PROFIT_SHARING_LINE_STATUSES = ['pending', 'paid', 'skipped'] as const;
export type ProfitSharingLineStatus = (typeof PROFIT_SHARING_LINE_STATUSES)[number];

export const PROJECT_FUND_SETTLEMENT_STATUSES = ['draft', 'approved', 'paid', 'cancelled'] as const;
export type ProjectFundSettlementStatus = (typeof PROJECT_FUND_SETTLEMENT_STATUSES)[number];

export const INVESTOR_REPORT_STATUSES = ['draft', 'published', 'withdrawn'] as const;
export type InvestorReportStatus = (typeof INVESTOR_REPORT_STATUSES)[number];

/** Code types of `investor.code_numberings`. */
export const INVESTOR_CODE_TYPES = [
	'investor',
	'agreement',
	'fund_transaction',
	'profit_sharing_period',
	'project_fund_settlement',
	'report',
] as const;
export type InvestorCodeType = (typeof INVESTOR_CODE_TYPES)[number];

const id = () =>
	uuid('id')
		.primaryKey()
		.default(sql`uuidv7()`);

const timestamps = {
	createdAt: unixTimestamp('created_at').notNull(),
	updatedAt: unixTimestamp('updated_at')
		.notNull()
		.$onUpdate(() => new Date()),
	deletedAt: unixTimestampNullable('deleted_at'),
};

const money = (name: string) => bigint(name, { mode: 'number' });

/* ------------------------------------------------------------------------ *
 * investor.investors
 * ------------------------------------------------------------------------ */

/** IV-7: one investor registered by the owner, with an optional portal login. */
export const investors = investorSchema.table(
	'investors',
	{
		id: id(),
		code: varchar('code', { length: 32 }).notNull(),
		name: text('name').notNull(),
		/** Lower-cased by the service; the portal invitation goes here. */
		email: text('email').notNull(),
		phone: varchar('phone', { length: 32 }),
		/** NPWP. */
		taxId: varchar('tax_id', { length: 32 }),
		address: text('address'),
		bankName: text('bank_name'),
		bankAccountNumber: varchar('bank_account_number', { length: 64 }),
		bankAccountHolder: text('bank_account_holder'),
		/** Logical reference to auth.users.id — set when the investor claims the invitation. */
		userId: text('user_id'),
		status: text('status').$type<InvestorStatus>().notNull().default('active'),
		notes: text('notes'),
		/** Logical reference to auth.users.id. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('investors_code_uq').on(table.code).where(sql`deleted_at IS NULL`),
		uniqueIndex('investors_email_uq').on(table.email).where(sql`deleted_at IS NULL`),
		uniqueIndex('investors_user_id_uq')
			.on(table.userId)
			.where(sql`deleted_at IS NULL AND user_id IS NOT NULL`),
		check('investors_status_check', sql`status IN ('active', 'inactive')`),
	],
);

/* ------------------------------------------------------------------------ *
 * investor.agreements
 * ------------------------------------------------------------------------ */

/** IV-2: the terms between the company and one investor. */
export const agreements = investorSchema.table(
	'agreements',
	{
		id: id(),
		code: varchar('code', { length: 32 }).notNull(),
		investorId: uuid('investor_id')
			.notNull()
			.references(() => investors.id, { onDelete: 'restrict' }),
		kind: text('kind').$type<AgreementKind>().notNull(),
		status: text('status').$type<AgreementStatus>().notNull().default('draft'),
		signedOn: date('signed_on'),
		startsOn: date('starts_on').notNull(),
		endsOn: date('ends_on'),
		/** Loan only. */
		principalAmount: money('principal_amount'),
		returnType: text('return_type').$type<LoanReturnType>(),
		returnRateBps: integer('return_rate_bps'),
		returnAmount: money('return_amount'),
		installmentCount: integer('installment_count'),
		firstDueDate: date('first_due_date'),
		/** Project fund only. Logical reference to project.projects.id — cross-module FK omitted. */
		projectId: uuid('project_id'),
		committedAmount: money('committed_amount'),
		marginShareBps: integer('margin_share_bps'),
		notes: text('notes'),
		/** Logical reference to auth.users.id. */
		approvedBy: text('approved_by'),
		approvedAt: unixTimestampNullable('approved_at'),
		cancelledAt: unixTimestampNullable('cancelled_at'),
		cancelReason: text('cancel_reason'),
		/** Logical reference to auth.users.id. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('agreements_code_uq').on(table.code).where(sql`deleted_at IS NULL`),
		index('agreements_investor_id_idx').on(table.investorId),
		uniqueIndex('agreements_one_capital_uq')
			.on(table.investorId)
			.where(sql`deleted_at IS NULL AND kind = 'capital' AND status <> 'cancelled'`),
		index('agreements_project_id_idx').on(table.projectId),
		check('agreements_kind_check', sql`kind IN ('capital', 'loan', 'project_fund')`),
		check(
			'agreements_status_check',
			sql`status IN ('draft', 'active', 'completed', 'cancelled')`,
		),
		check(
			'agreements_return_type_check',
			sql`return_type IS NULL OR return_type IN ('percent_per_year', 'fixed_amount')`,
		),
		check(
			'agreements_shape_check',
			sql`(kind = 'capital' AND principal_amount IS NULL AND return_type IS NULL AND installment_count IS NULL AND project_id IS NULL AND committed_amount IS NULL AND margin_share_bps IS NULL) OR (kind = 'loan' AND principal_amount > 0 AND installment_count > 0 AND first_due_date IS NOT NULL AND project_id IS NULL AND ((return_type = 'percent_per_year' AND return_rate_bps >= 0 AND return_amount IS NULL) OR (return_type = 'fixed_amount' AND return_amount >= 0 AND return_rate_bps IS NULL))) OR (kind = 'project_fund' AND project_id IS NOT NULL AND committed_amount > 0 AND margin_share_bps BETWEEN 1 AND 10000 AND principal_amount IS NULL AND return_type IS NULL)`,
		),
		check('agreements_dates_check', sql`ends_on IS NULL OR ends_on >= starts_on`),
		check(
			'agreements_cancel_check',
			sql`status <> 'cancelled' OR (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL)`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * investor.fund_transactions
 * ------------------------------------------------------------------------ */

/**
 * G3/G17: deposits (capital, loan, project fund) and capital withdrawals.
 * A received deposit posts its journal in the same transaction.
 */
export const fundTransactions = investorSchema.table(
	'fund_transactions',
	{
		id: id(),
		code: varchar('code', { length: 32 }).notNull(),
		investorId: uuid('investor_id')
			.notNull()
			.references(() => investors.id, { onDelete: 'restrict' }),
		agreementId: uuid('agreement_id')
			.notNull()
			.references(() => agreements.id, { onDelete: 'restrict' }),
		direction: text('direction').$type<FundDirection>().notNull(),
		source: text('source').$type<FundSource>().notNull(),
		amount: money('amount').notNull(),
		status: text('status').$type<FundTransactionStatus>().notNull().default('submitted'),
		transferDate: date('transfer_date'),
		effectiveDate: date('effective_date'),
		/** Logical reference to document.documents.id — the transfer proof. */
		proofDocumentId: uuid('proof_document_id'),
		/** Logical reference to finance.cash_bank_accounts.id. */
		cashBankAccountId: uuid('cash_bank_account_id'),
		/** Logical reference to finance.journal_entries.id. */
		journalEntryId: uuid('journal_entry_id'),
		/** Logical reference to payment.payments.id — a withdrawal payout. */
		paymentId: uuid('payment_id'),
		note: text('note'),
		/** Logical reference to auth.users.id. */
		requestedBy: text('requested_by'),
		/** Logical reference to auth.users.id. */
		decidedBy: text('decided_by'),
		decidedAt: unixTimestampNullable('decided_at'),
		rejectionReason: text('rejection_reason'),
		/** Logical reference to auth.users.id. */
		paidBy: text('paid_by'),
		cancelledAt: unixTimestampNullable('cancelled_at'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('fund_transactions_code_uq').on(table.code).where(sql`deleted_at IS NULL`),
		index('fund_transactions_investor_id_idx').on(table.investorId),
		index('fund_transactions_agreement_date_idx').on(table.agreementId, table.effectiveDate),
		index('fund_transactions_status_idx').on(table.status),
		check('fund_transactions_direction_check', sql`direction IN ('in', 'out')`),
		check(
			'fund_transactions_source_check',
			sql`source IN ('initial', 'portal_request', 'owner_entry')`,
		),
		check(
			'fund_transactions_status_check',
			sql`status IN ('submitted', 'approved', 'received', 'paid', 'rejected', 'cancelled')`,
		),
		check('fund_transactions_amount_check', sql`amount > 0`),
		check(
			'fund_transactions_flow_check',
			sql`(direction = 'in' AND status IN ('submitted', 'received', 'rejected', 'cancelled')) OR (direction = 'out' AND status IN ('submitted', 'approved', 'paid', 'rejected', 'cancelled'))`,
		),
		check(
			'fund_transactions_initial_check',
			sql`source <> 'initial' OR (direction = 'in' AND status = 'received')`,
		),
		check(
			'fund_transactions_effective_check',
			sql`status NOT IN ('received', 'paid') OR effective_date IS NOT NULL`,
		),
		check(
			'fund_transactions_rejected_check',
			sql`status <> 'rejected' OR rejection_reason IS NOT NULL`,
		),
		check(
			'fund_transactions_cancelled_check',
			sql`status <> 'cancelled' OR cancelled_at IS NOT NULL`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * investor.loan_installments
 * ------------------------------------------------------------------------ */

/** IV-4, G14: the flat schedule of a loan; overdue is derived, never stored. */
export const loanInstallments = investorSchema.table(
	'loan_installments',
	{
		id: id(),
		agreementId: uuid('agreement_id')
			.notNull()
			.references(() => agreements.id, { onDelete: 'restrict' }),
		sequence: integer('sequence').notNull(),
		dueDate: date('due_date').notNull(),
		principalAmount: money('principal_amount').notNull(),
		returnAmount: money('return_amount').notNull(),
		totalAmount: money('total_amount').notNull(),
		status: text('status').$type<LoanInstallmentStatus>().notNull().default('scheduled'),
		paidOn: date('paid_on'),
		/** Logical reference to payment.payments.id. */
		paymentId: uuid('payment_id'),
		/** Logical reference to finance.journal_entries.id. */
		journalEntryId: uuid('journal_entry_id'),
		reminderSentAt: unixTimestampNullable('reminder_sent_at'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('loan_installments_agreement_sequence_uq')
			.on(table.agreementId, table.sequence)
			.where(sql`deleted_at IS NULL`),
		index('loan_installments_status_due_idx').on(table.status, table.dueDate),
		check('loan_installments_sequence_check', sql`sequence > 0`),
		check(
			'loan_installments_amounts_check',
			sql`principal_amount >= 0 AND return_amount >= 0 AND total_amount > 0`,
		),
		check(
			'loan_installments_total_check',
			sql`total_amount = principal_amount + return_amount`,
		),
		check(
			'loan_installments_status_check',
			sql`status IN ('scheduled', 'paid', 'cancelled')`,
		),
		check('loan_installments_paid_check', sql`status <> 'paid' OR paid_on IS NOT NULL`),
	],
);

/* ------------------------------------------------------------------------ *
 * investor.profit_sharing_settings
 * ------------------------------------------------------------------------ */

/** IV-5 revised (G6-G11): versioned global settings, effective from a period start. */
export const profitSharingSettings = investorSchema.table(
	'profit_sharing_settings',
	{
		id: id(),
		effectiveFrom: date('effective_from').notNull(),
		frequency: text('frequency').$type<ProfitSharingFrequency>().notNull(),
		investorShareBps: integer('investor_share_bps').notNull(),
		reserveBps: integer('reserve_bps').notNull().default(0),
		minCashBalance: money('min_cash_balance').notNull().default(0),
		note: text('note'),
		/** Logical reference to auth.users.id. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('profit_sharing_settings_effective_uq')
			.on(table.effectiveFrom)
			.where(sql`deleted_at IS NULL`),
		check(
			'profit_sharing_settings_frequency_check',
			sql`frequency IN ('monthly', 'quarterly', 'semiannual', 'annual')`,
		),
		check(
			'profit_sharing_settings_share_check',
			sql`investor_share_bps BETWEEN 0 AND 10000`,
		),
		check('profit_sharing_settings_reserve_check', sql`reserve_bps BETWEEN 0 AND 10000`),
		check('profit_sharing_settings_min_cash_check', sql`min_cash_balance >= 0`),
		check(
			'profit_sharing_settings_day_check',
			sql`EXTRACT(DAY FROM effective_from) = 1`,
		),
		check(
			'profit_sharing_settings_alignment_check',
			sql`frequency = 'monthly' OR (frequency = 'quarterly' AND EXTRACT(MONTH FROM effective_from) IN (1, 4, 7, 10)) OR (frequency = 'semiannual' AND EXTRACT(MONTH FROM effective_from) IN (1, 7)) OR (frequency = 'annual' AND EXTRACT(MONTH FROM effective_from) = 1)`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * investor.profit_sharing_periods / profit_sharing_lines
 * ------------------------------------------------------------------------ */

/** One profit-sharing run over one calendar period, with every breakdown step. */
export const profitSharingPeriods = investorSchema.table(
	'profit_sharing_periods',
	{
		id: id(),
		code: varchar('code', { length: 32 }).notNull(),
		settingsId: uuid('settings_id')
			.notNull()
			.references(() => profitSharingSettings.id, { onDelete: 'restrict' }),
		frequency: text('frequency').$type<ProfitSharingFrequency>().notNull(),
		periodStart: date('period_start').notNull(),
		periodEnd: date('period_end').notNull(),
		investorShareBps: integer('investor_share_bps').notNull(),
		reserveBps: integer('reserve_bps').notNull(),
		minCashBalance: money('min_cash_balance').notNull(),
		profitBeforeTax: money('profit_before_tax').notNull().default(0),
		incomeTax: money('income_tax').notNull().default(0),
		profitAfterTax: money('profit_after_tax').notNull().default(0),
		lossCarriedIn: money('loss_carried_in').notNull().default(0),
		projectFundShare: money('project_fund_share').notNull().default(0),
		reserveAmount: money('reserve_amount').notNull().default(0),
		distributableAmount: money('distributable_amount').notNull().default(0),
		investorPoolAmount: money('investor_pool_amount').notNull().default(0),
		totalAverageCapital: money('total_average_capital').notNull().default(0),
		cashBalance: money('cash_balance').notNull().default(0),
		deferredCarriedIn: money('deferred_carried_in').notNull().default(0),
		cashCapAmount: money('cash_cap_amount').notNull().default(0),
		payableAmount: money('payable_amount').notNull().default(0),
		lossCarriedOut: money('loss_carried_out').notNull().default(0),
		status: text('status').$type<ProfitSharingPeriodStatus>().notNull().default('draft'),
		calculatedAt: unixTimestampNullable('calculated_at'),
		/** Logical reference to auth.users.id. */
		approvedBy: text('approved_by'),
		approvedAt: unixTimestampNullable('approved_at'),
		/** Logical reference to finance.journal_entries.id — the approval accrual. */
		journalEntryId: uuid('journal_entry_id'),
		publishedAt: unixTimestampNullable('published_at'),
		paidAt: unixTimestampNullable('paid_at'),
		cancelledAt: unixTimestampNullable('cancelled_at'),
		cancelReason: text('cancel_reason'),
		/** Logical reference to auth.users.id. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('profit_sharing_periods_code_uq').on(table.code).where(sql`deleted_at IS NULL`),
		uniqueIndex('profit_sharing_periods_start_uq')
			.on(table.periodStart)
			.where(sql`deleted_at IS NULL AND status <> 'cancelled'`),
		index('profit_sharing_periods_settings_id_idx').on(table.settingsId),
		check(
			'profit_sharing_periods_frequency_check',
			sql`frequency IN ('monthly', 'quarterly', 'semiannual', 'annual')`,
		),
		check(
			'profit_sharing_periods_status_check',
			sql`status IN ('draft', 'approved', 'paid', 'cancelled')`,
		),
		check('profit_sharing_periods_range_check', sql`period_end >= period_start`),
		check('profit_sharing_periods_day_check', sql`EXTRACT(DAY FROM period_start) = 1`),
		check(
			'profit_sharing_periods_settings_check',
			sql`investor_share_bps BETWEEN 0 AND 10000 AND reserve_bps BETWEEN 0 AND 10000 AND min_cash_balance >= 0`,
		),
		check(
			'profit_sharing_periods_amounts_check',
			sql`loss_carried_in >= 0 AND project_fund_share >= 0 AND reserve_amount >= 0 AND distributable_amount >= 0 AND investor_pool_amount >= 0 AND total_average_capital >= 0 AND deferred_carried_in >= 0 AND cash_cap_amount >= 0 AND loss_carried_out >= 0`,
		),
		check(
			'profit_sharing_periods_payable_check',
			sql`payable_amount >= 0 AND payable_amount = investor_pool_amount + deferred_carried_in - cash_cap_amount`,
		),
		check(
			'profit_sharing_periods_cancel_check',
			sql`status <> 'cancelled' OR (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL)`,
		),
	],
);

/** One capital investor's part of a profit-sharing period. */
export const profitSharingLines = investorSchema.table(
	'profit_sharing_lines',
	{
		id: id(),
		periodId: uuid('period_id')
			.notNull()
			.references(() => profitSharingPeriods.id, { onDelete: 'restrict' }),
		investorId: uuid('investor_id')
			.notNull()
			.references(() => investors.id, { onDelete: 'restrict' }),
		agreementId: uuid('agreement_id')
			.notNull()
			.references(() => agreements.id, { onDelete: 'restrict' }),
		averageCapital: money('average_capital').notNull().default(0),
		shareAmount: money('share_amount').notNull().default(0),
		deferredIn: money('deferred_in').notNull().default(0),
		deferredOut: money('deferred_out').notNull().default(0),
		payableAmount: money('payable_amount').notNull().default(0),
		status: text('status').$type<ProfitSharingLineStatus>().notNull().default('pending'),
		paidOn: date('paid_on'),
		/** Logical reference to payment.payments.id. */
		paymentId: uuid('payment_id'),
		/** Logical reference to finance.journal_entries.id. */
		journalEntryId: uuid('journal_entry_id'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('profit_sharing_lines_period_investor_uq')
			.on(table.periodId, table.investorId)
			.where(sql`deleted_at IS NULL`),
		index('profit_sharing_lines_investor_id_idx').on(table.investorId),
		check(
			'profit_sharing_lines_amounts_check',
			sql`average_capital >= 0 AND share_amount >= 0 AND deferred_in >= 0 AND deferred_out >= 0`,
		),
		check(
			'profit_sharing_lines_payable_check',
			sql`payable_amount >= 0 AND payable_amount = share_amount + deferred_in - deferred_out`,
		),
		check(
			'profit_sharing_lines_status_check',
			sql`status IN ('pending', 'paid', 'skipped')`,
		),
		check('profit_sharing_lines_paid_check', sql`status <> 'paid' OR paid_on IS NOT NULL`),
	],
);

/* ------------------------------------------------------------------------ *
 * investor.project_fund_settlements
 * ------------------------------------------------------------------------ */

/** IV-2c, G13: principal back plus the investor's share of the project margin. */
export const projectFundSettlements = investorSchema.table(
	'project_fund_settlements',
	{
		id: id(),
		code: varchar('code', { length: 32 }).notNull(),
		agreementId: uuid('agreement_id')
			.notNull()
			.references(() => agreements.id, { onDelete: 'restrict' }),
		investorId: uuid('investor_id')
			.notNull()
			.references(() => investors.id, { onDelete: 'restrict' }),
		/** Logical reference to project.projects.id — cross-module FK omitted. */
		projectId: uuid('project_id'),
		contractValue: money('contract_value').notNull().default(0),
		projectCost: money('project_cost').notNull().default(0),
		margin: money('margin').notNull().default(0),
		marginShareBps: integer('margin_share_bps').notNull(),
		shareAmount: money('share_amount').notNull().default(0),
		principalAmount: money('principal_amount').notNull().default(0),
		totalAmount: money('total_amount').notNull().default(0),
		status: text('status').$type<ProjectFundSettlementStatus>().notNull().default('draft'),
		periodId: uuid('period_id').references(() => profitSharingPeriods.id, {
			onDelete: 'restrict',
		}),
		/** Logical reference to auth.users.id. */
		approvedBy: text('approved_by'),
		approvedAt: unixTimestampNullable('approved_at'),
		/** Logical reference to finance.journal_entries.id. */
		journalEntryId: uuid('journal_entry_id'),
		/** Logical reference to payment.payments.id. */
		paymentId: uuid('payment_id'),
		paidOn: date('paid_on'),
		cancelledAt: unixTimestampNullable('cancelled_at'),
		cancelReason: text('cancel_reason'),
		/** Logical reference to auth.users.id. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('project_fund_settlements_code_uq')
			.on(table.code)
			.where(sql`deleted_at IS NULL`),
		uniqueIndex('project_fund_settlements_agreement_uq')
			.on(table.agreementId)
			.where(sql`deleted_at IS NULL AND status <> 'cancelled'`),
		index('project_fund_settlements_investor_id_idx').on(table.investorId),
		check(
			'project_fund_settlements_status_check',
			sql`status IN ('draft', 'approved', 'paid', 'cancelled')`,
		),
		check(
			'project_fund_settlements_share_bps_check',
			sql`margin_share_bps BETWEEN 1 AND 10000`,
		),
		check(
			'project_fund_settlements_amounts_check',
			sql`contract_value >= 0 AND project_cost >= 0 AND share_amount >= 0 AND principal_amount >= 0`,
		),
		check(
			'project_fund_settlements_total_check',
			sql`total_amount = principal_amount + share_amount`,
		),
		check(
			'project_fund_settlements_paid_check',
			sql`status <> 'paid' OR paid_on IS NOT NULL`,
		),
		check(
			'project_fund_settlements_cancel_check',
			sql`status <> 'cancelled' OR (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL)`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * investor.reports
 * ------------------------------------------------------------------------ */

/** IV-6: the company summary the owner publishes to investors (not the ledger). */
export const investorReports = investorSchema.table(
	'reports',
	{
		id: id(),
		code: varchar('code', { length: 32 }).notNull(),
		title: text('title').notNull(),
		periodYear: integer('period_year').notNull(),
		revenue: money('revenue').notNull().default(0),
		profitAfterTax: money('profit_after_tax').notNull().default(0),
		/** ERP-0254: payable_amount of the approved or paid periods starting in the year. */
		profitShared: money('profit_shared').notNull().default(0),
		summary: text('summary'),
		status: text('status').$type<InvestorReportStatus>().notNull().default('draft'),
		/** Logical reference to auth.users.id. */
		publishedBy: text('published_by'),
		publishedAt: unixTimestampNullable('published_at'),
		/** Logical reference to auth.users.id. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('reports_code_uq').on(table.code).where(sql`deleted_at IS NULL`),
		index('reports_period_year_idx').on(table.periodYear),
		check('reports_status_check', sql`status IN ('draft', 'published', 'withdrawn')`),
		check('reports_period_year_check', sql`period_year BETWEEN 2000 AND 2999`),
		check(
			'reports_published_check',
			sql`status <> 'published' OR published_at IS NOT NULL`,
		),
		check('reports_profit_shared_check', sql`profit_shared >= 0`),
	],
);

/* ------------------------------------------------------------------------ *
 * investor.trusted_devices
 * ------------------------------------------------------------------------ */

/** Why a trusted device stopped being trusted. */
export const TRUSTED_DEVICE_REVOKE_REASONS = ['investor', 'password_changed', 'deactivated'] as const;
export type TrustedDeviceRevokeReason = (typeof TRUSTED_DEVICE_REVOKE_REASONS)[number];

/**
 * ERP-0254 (IV-9): a device the investor verified with an emailed code. The
 * portal guard serves no data until the device cookie matches a live row.
 */
export const trustedDevices = investorSchema.table(
	'trusted_devices',
	{
		id: id(),
		investorId: uuid('investor_id')
			.notNull()
			.references(() => investors.id, { onDelete: 'restrict' }),
		/** SHA-256 of the raw device token (the cookie holds the raw token). */
		tokenHash: text('token_hash').notNull(),
		label: varchar('label', { length: 200 }),
		verifiedAt: unixTimestamp('verified_at').notNull(),
		lastUsedAt: unixTimestampNullable('last_used_at'),
		expiresAt: unixTimestamp('expires_at').notNull(),
		revokedAt: unixTimestampNullable('revoked_at'),
		revokeReason: text('revoke_reason').$type<TrustedDeviceRevokeReason>(),
		...timestamps,
	},
	(table) => [
		uniqueIndex('trusted_devices_token_hash_uq').on(table.tokenHash).where(sql`deleted_at IS NULL`),
		index('trusted_devices_investor_id_idx').on(table.investorId),
		check('trusted_devices_expiry_check', sql`expires_at > verified_at`),
		check(
			'trusted_devices_revoke_reason_check',
			sql`revoke_reason IS NULL OR revoke_reason IN ('investor', 'password_changed', 'deactivated')`,
		),
		check('trusted_devices_revoked_check', sql`revoked_at IS NULL OR revoke_reason IS NOT NULL`),
	],
);

/* ------------------------------------------------------------------------ *
 * investor.code_numberings
 * ------------------------------------------------------------------------ */

export const investorCodeNumberings = createCodeNumberingTable(investorSchema);

export type TInvestorSelect = typeof investors.$inferSelect;
export type TInvestorInsert = typeof investors.$inferInsert;
export type TAgreementSelect = typeof agreements.$inferSelect;
export type TAgreementInsert = typeof agreements.$inferInsert;
export type TFundTransactionSelect = typeof fundTransactions.$inferSelect;
export type TFundTransactionInsert = typeof fundTransactions.$inferInsert;
export type TLoanInstallmentSelect = typeof loanInstallments.$inferSelect;
export type TLoanInstallmentInsert = typeof loanInstallments.$inferInsert;
export type TProfitSharingSettingsSelect = typeof profitSharingSettings.$inferSelect;
export type TProfitSharingSettingsInsert = typeof profitSharingSettings.$inferInsert;
export type TProfitSharingPeriodSelect = typeof profitSharingPeriods.$inferSelect;
export type TProfitSharingPeriodInsert = typeof profitSharingPeriods.$inferInsert;
export type TProfitSharingLineSelect = typeof profitSharingLines.$inferSelect;
export type TProfitSharingLineInsert = typeof profitSharingLines.$inferInsert;
export type TProjectFundSettlementSelect = typeof projectFundSettlements.$inferSelect;
export type TProjectFundSettlementInsert = typeof projectFundSettlements.$inferInsert;
export type TInvestorReportSelect = typeof investorReports.$inferSelect;
export type TInvestorReportInsert = typeof investorReports.$inferInsert;
export type TTrustedDeviceSelect = typeof trustedDevices.$inferSelect;
export type TTrustedDeviceInsert = typeof trustedDevices.$inferInsert;
