import { z } from 'zod';
import {
	ACCOUNT_TYPES,
	CASH_FLOW_CATEGORIES,
	NORMAL_BALANCES,
	POSTING_RULE_DISCRIMINATORS,
} from '@drizzle/schemas/finance.schema';
import { POSTING_EVENT_TYPES, POSTING_ROLES } from '../constants/posting-roles';

/** Shared `:id` param. */
export const ledgerIdParamSchema = z.object({ id: z.string().uuid() });

export const isoDate = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

export const minorAmount = z
	.number()
	.int()
	.nonnegative()
	.max(Number.MAX_SAFE_INTEGER);

/* ----------------------------- chart of accounts ----------------------------- */

export const accountCreateSchema = z.object({
	code: z.string().min(1).max(32),
	name: z.string().min(1),
	accountType: z.enum(ACCOUNT_TYPES),
	normalBalance: z.enum(NORMAL_BALANCES).default('debit'),
	parentAccountId: z.string().uuid().nullish().transform((v) => v ?? null),
	isPostable: z.boolean().default(true),
	cashFlowCategory: z.enum(CASH_FLOW_CATEGORIES).nullish().transform((v) => v ?? null),
	description: z.string().nullish().transform((v) => v ?? null),
});

export const accountUpdateSchema = z
	.object({
		name: z.string().min(1).optional(),
		isPostable: z.boolean().optional(),
		isActive: z.boolean().optional(),
		cashFlowCategory: z.enum(CASH_FLOW_CATEGORIES).nullable().optional(),
		description: z.string().nullable().optional(),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: 'At least one field is required',
	});

export const ACCOUNT_SORT_FIELDS = ['code', 'name', 'accountType', 'isActive', 'createdAt', 'updatedAt'] as const;

export const accountListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1),
	limit: z.coerce.number().int().positive().max(100).default(50),
	accountType: z.enum(ACCOUNT_TYPES).optional(),
	sort: z.enum(ACCOUNT_SORT_FIELDS).default('createdAt').describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
	/** Case-insensitive match on `code` or `name`. */
	search: z.string().trim().max(100).optional(),
	/**
	 * Comma-separated account ids (at most 100), for label lookups of values a
	 * screen only holds by id (M09-2 account picker, ERP-0211).
	 */
	ids: z
		.string()
		.optional()
		.transform((value) =>
			value === undefined
				? undefined
				: value
						.split(',')
						.map((id) => id.trim())
						.filter((id) => id !== ''),
		)
		.pipe(z.array(z.uuid()).max(100).optional()),
	isActive: z
		.enum(['true', 'false'])
		.optional()
		.transform((v) => (v === undefined ? undefined : v === 'true')),
	isPostable: z
		.enum(['true', 'false'])
		.optional()
		.transform((v) => (v === undefined ? undefined : v === 'true')),
});

/* ----------------------------- accounting periods ----------------------------- */

export const periodCreateSchema = z.object({
	periodYear: z.coerce.number().int().min(2000).max(2100),
	periodMonth: z.coerce.number().int().min(1).max(12),
});

export const PERIOD_SORT_FIELDS = ['periodYear', 'periodMonth', 'startDate', 'endDate', 'status', 'createdAt'] as const;

export const periodListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1),
	limit: z.coerce.number().int().positive().max(100).default(24),
	sort: z.enum(PERIOD_SORT_FIELDS).default('createdAt').describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

export const periodTransitionSchema = z.object({
	to: z.enum(['closed', 'locked', 'open']),
	/** Why the period changes state; kept in the audit log (ERP-0130). */
	reason: z.string().trim().max(500).nullish().transform((v) => v ?? null),
});

/* ----------------------------- journal entries ----------------------------- */

export const journalLineInputSchema = z
	.object({
		accountId: z.string().uuid(),
		debit: minorAmount.default(0),
		credit: minorAmount.default(0),
		description: z.string().nullish().transform((v) => v ?? null),
		costCenterId: z.string().uuid().nullish().transform((v) => v ?? null),
		projectId: z.string().uuid().nullish().transform((v) => v ?? null),
		partyType: z.string().nullish().transform((v) => v ?? null),
		partyId: z.string().nullish().transform((v) => v ?? null),
	})
	.refine((line) => (line.debit > 0) !== (line.credit > 0), {
		message: 'Each line must carry exactly one of debit or credit',
	});

export const journalEntryCreateSchema = z
	.object({
		entryDate: isoDate,
		description: z.string().nullish().transform((v) => v ?? null),
		/** Adjusting entry: the only kind a soft-closed period accepts (ERP-0130). */
		isAdjusting: z.boolean().default(false),
		lines: z.array(journalLineInputSchema).min(2),
	})
	.refine((data) => data.lines.length >= 2, {
		message: 'A journal entry needs at least two lines',
	});

export const JOURNAL_ENTRY_SORT_FIELDS = [
	'code',
	'entryDate',
	'status',
	'totalDebit',
	'totalCredit',
	'postedAt',
	'createdAt',
] as const;

export const journalEntryListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1),
	limit: z.coerce.number().int().positive().max(100).default(20),
	year: z.coerce.number().int().min(2000).max(2100).optional(),
	month: z.coerce.number().int().min(1).max(12).optional(),
	status: z
		.enum(['draft', 'submitted', 'approved', 'posted', 'reversed', 'void'])
		.optional(),
	sort: z.enum(JOURNAL_ENTRY_SORT_FIELDS).default('createdAt').describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

/** Manual reversal: the reason is mandatory (grill Q54). */
export const journalReversalCreateSchema = z.object({
	entryDate: isoDate.optional(),
	reason: z.string().trim().min(1).max(500),
});

/** Rejecting a submitted journal back to draft needs a reason. */
export const journalRejectSchema = z.object({
	reason: z.string().trim().min(1).max(500),
});

/* ----------------------------- cost centres (ERP-0127) ----------------------------- */

export const costCenterCreateSchema = z.object({
	code: z.string().trim().min(1).max(32),
	name: z.string().trim().min(1).max(200),
	parentCostCenterId: z.string().uuid().nullish().transform((v) => v ?? null),
	description: z.string().nullish().transform((v) => v ?? null),
});

export const costCenterUpdateSchema = z
	.object({
		name: z.string().trim().min(1).max(200).optional(),
		parentCostCenterId: z.string().uuid().nullable().optional(),
		isActive: z.boolean().optional(),
		description: z.string().nullable().optional(),
	})
	.refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' });

export const COST_CENTER_SORT_FIELDS = ['code', 'name', 'isActive', 'createdAt'] as const;

export const costCenterListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1),
	limit: z.coerce.number().int().positive().max(100).default(50),
	search: z.string().trim().min(1).optional(),
	sort: z.enum(COST_CENTER_SORT_FIELDS).default('createdAt').describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
	isActive: z
		.enum(['true', 'false'])
		.transform((v) => v === 'true')
		.optional(),
});

/* ----------------------------- posting rules (ERP-0128) ----------------------------- */

export const postingRuleCreateSchema = z
	.object({
		eventType: z.enum(POSTING_EVENT_TYPES).default('*'),
		role: z.enum(POSTING_ROLES),
		discriminatorType: z.enum(POSTING_RULE_DISCRIMINATORS).default(''),
		discriminatorValue: z.string().trim().max(128).default(''),
		accountId: z.string().uuid(),
		description: z.string().nullish().transform((v) => v ?? null),
	})
	.refine((data) => (data.discriminatorType === '') === (data.discriminatorValue === ''), {
		message: 'A discriminator needs both a type and a value',
		path: ['discriminatorValue'],
	});

export const postingRuleUpdateSchema = z
	.object({
		accountId: z.string().uuid().optional(),
		isActive: z.boolean().optional(),
		description: z.string().nullable().optional(),
	})
	.refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' });

export const postingRuleListQuerySchema = z.object({
	eventType: z.string().min(1).optional(),
	role: z.string().min(1).optional(),
	includeInactive: z
		.enum(['true', 'false'])
		.transform((v) => v === 'true')
		.optional(),
});

/* ----------------------------- ledger reports (ERP-0133) ----------------------------- */

export const trialBalanceQuerySchema = z
	.object({ startDate: isoDate, endDate: isoDate })
	.refine((d) => d.startDate <= d.endDate, { message: 'startDate must not be after endDate', path: ['endDate'] });

export const generalLedgerQuerySchema = z
	.object({ accountId: z.string().uuid(), startDate: isoDate, endDate: isoDate })
	.refine((d) => d.startDate <= d.endDate, { message: 'startDate must not be after endDate', path: ['endDate'] });

/* ----------------------------- opening balances (F3) ----------------------------- */

export const openingBalanceRowSchema = z.object({
	accountId: z.string().uuid(),
	asOfDate: isoDate,
	debitBalance: minorAmount.default(0),
	creditBalance: minorAmount.default(0),
	description: z.string().nullish().transform((v) => v ?? null),
});

export const openingBalanceUpdateSchema = z
	.object({
		debitBalance: minorAmount.optional(),
		creditBalance: minorAmount.optional(),
		description: z.string().nullable().optional(),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: 'At least one field is required',
	});

/* ----------------------------- cash/bank (F3) ----------------------------- */

export const cashBankAccountCreateSchema = z.object({
	code: z.string().min(1).max(32),
	name: z.string().min(1),
	accountType: z.enum(['cash', 'bank', 'ewallet', 'clearing']).default('bank'),
	bankName: z.string().nullish().transform((v) => v ?? null),
	accountNumber: z.string().nullish().transform((v) => v ?? null),
	accountHolder: z.string().nullish().transform((v) => v ?? null),
	/** Which invoice kind prints this account; `null` = never printed. */
	invoiceUsage: z.enum(['vat', 'non_vat']).nullish().transform((v) => v ?? null),
	isPrimary: z.boolean().default(false),
	/** Informasional (finance plan F3 Q3) — GL tetap dari opening-balance JE. */
	openingBalance: minorAmount.default(0),
	glAccountId: z.string().uuid().nullish().transform((v) => v ?? null),
});

export const cashBankAccountUpdateSchema = z
	.object({
		name: z.string().min(1).optional(),
		bankName: z.string().nullable().optional(),
		accountNumber: z.string().nullable().optional(),
		accountHolder: z.string().nullable().optional(),
		invoiceUsage: z.enum(['vat', 'non_vat']).nullable().optional(),
		isPrimary: z.boolean().optional(),
		isActive: z.boolean().optional(),
		glAccountId: z.string().uuid().nullable().optional(),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: 'At least one field is required',
	});

export const cashBankMovementSchema = z.object({
	cashBankAccountId: z.string().uuid(),
	transactionDate: isoDate,
	direction: z.enum(['in', 'out']),
	amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
	description: z.string().nullish().transform((v) => v ?? null),
	referenceNumber: z.string().nullish().transform((v) => v ?? null),
	counterpartAccountId: z.string().uuid(),
});

/**
 * Fund transfer between two treasury accounts (M09-15): one journal, an
 * `out` movement on the source and an `in` movement on the destination.
 */
export const cashBankTransferSchema = z
	.object({
		fromAccountId: z.string().uuid(),
		toAccountId: z.string().uuid(),
		transactionDate: isoDate,
		amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
		description: z.string().max(500).nullish().transform((v) => v ?? null),
		referenceNumber: z.string().max(100).nullish().transform((v) => v ?? null),
	})
	.refine((data) => data.fromAccountId !== data.toAccountId, {
		message: 'Source and destination must be different accounts',
		path: ['toAccountId'],
	});

/**
 * Cancelling a manual movement (M09-16). The 10-500 character rule lives in
 * the service so the client gets its own translated message; this only
 * bounds the payload.
 */
export const cashBankReversalSchema = z.object({
	reason: z.string().max(2000),
});

/**
 * Window for the dashboard's cash in/out aggregate (M01, ERP-0113).
 *
 * @remarks
 * Business dates (Asia/Jakarta `YYYY-MM-DD`), inclusive, keyed on
 * `transaction_date`. Only `posted` movements count; opening balances never do.
 */
export const cashBankSummaryQuerySchema = z
	.object({
		from: isoDate,
		to: isoDate,
		groupBy: z.enum(['month', 'day']).default('month'),
	})
	.refine((query) => query.from <= query.to, {
		message: 'from must not be after to',
	});

export type TCashBankSummaryQuery = z.output<typeof cashBankSummaryQuerySchema>;

export const CASH_BANK_MOVEMENT_SORT_FIELDS = [
	'code',
	'transactionDate',
	'direction',
	'amount',
	'status',
	'createdAt',
] as const;

export const cashBankMovementListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1),
	limit: z.coerce.number().int().positive().max(100).default(20),
	cashBankAccountId: z.string().uuid().optional(),
	sort: z.enum(CASH_BANK_MOVEMENT_SORT_FIELDS).default('createdAt').describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});
