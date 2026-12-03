import { z } from 'zod';
import { EXPENSE_CLAIM_STATUSES } from '@drizzle/schemas/finance.schema';
import { isoDate, minorAmount } from './ledger.contract';

/**
 * Employee expense claim (ERP-0013).
 *
 * @remarks
 * `categoryCode` is a `chart_of_accounts.code` of an active expense account;
 * the approve step resolves each code to a postable account. `totalAmount` is
 * never taken from the client — the service derives it from the lines.
 */
export const expenseClaimItemInputSchema = z.object({
	expenseDate: isoDate.nullish().describe('Day the expense was incurred, `YYYY-MM-DD`; optional').transform((v) => v ?? null),
	categoryCode: z
		.string()
		.trim()
		.min(1)
		.max(32)
		.describe('Code of an active, postable expense account of the chart of accounts; checked when the claim is approved'),
	description: z.string().trim().max(500).nullish().describe('What the expense was for').transform((v) => v ?? null),
	amount: minorAmount.describe('Amount before tax in IDR minor units (rupiah x 100)'),
	taxAmount: minorAmount.default(0).describe('Input tax of the line in IDR minor units; defaults to 0'),
});

export const expenseClaimCreateSchema = z.object({
	employeeId: z.string().uuid().describe('Employee the claim is for; must exist, not be terminated and belong to the organization'),
	projectId: z.uuid().nullish().describe('Project the costs belong to (its budget is checked on submit); must exist').transform((v) => v ?? null),
	claimDate: isoDate.describe('Claim date, `YYYY-MM-DD`; also the date of the approval journal'),
	notes: z.string().trim().max(2000).nullish().describe('Free-text notes').transform((v) => v ?? null),
	items: z.array(expenseClaimItemInputSchema).min(1).max(200).describe('Expense lines (1 to 200); `totalAmount` is derived from them'),
});

export const expenseClaimUpdateSchema = z
	.object({
		employeeId: z.string().uuid().optional().describe('Another employee; same rules as on create'),
		projectId: z.uuid().nullable().optional().describe('Project, or null to detach it'),
		claimDate: isoDate.optional().describe('Claim date, `YYYY-MM-DD`'),
		notes: z.string().trim().max(2000).nullable().optional().describe('Notes, or null to clear them'),
		items: z.array(expenseClaimItemInputSchema).min(1).max(200).optional().describe('Replaces ALL lines when present; omit to keep the current lines'),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: 'At least one field is required',
	});

export const EXPENSE_CLAIM_SORT_FIELDS = [
	'code',
	'claimDate',
	'totalAmount',
	'createdAt',
] as const;

export const expenseClaimListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().positive().max(100).default(20).describe('Rows per page, 1 to 100'),
	status: z.enum(EXPENSE_CLAIM_STATUSES).optional().describe('Only claims in this status'),
	employeeId: z.string().uuid().optional().describe('Only claims of this employee'),
	/** Inclusive `claim_date` range. */
	from: isoDate.optional().describe('Earliest claim date, `YYYY-MM-DD` (inclusive)'),
	to: isoDate.optional().describe('Latest claim date, `YYYY-MM-DD` (inclusive)'),
	/** Claim code. Employee names live in another module, so they are not searched here. */
	search: z.string().trim().max(100).optional().describe('Part of the claim code'),
	sortBy: z.enum(EXPENSE_CLAIM_SORT_FIELDS).default('claimDate').describe('Sort column'),
	sortDir: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});
