import { z } from 'zod';
import { EXPENSE_CLAIM_STATUSES, TRAVEL_CATEGORIES, TRAVEL_TRANSPORT_KINDS } from '@drizzle/schemas/finance.schema';
import { docDate, docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the expense claim routes (also read by the employee
 * portal) as `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns (drizzle rows, JSON-encoded: dates as
 * ISO strings). The controller checks each against the service's return type
 * with `AssertDoc<DocFits<…>>`. Nothing here validates a response.
 */

/** The travel columns a line carries when it was filed from the employee portal; null/false on a line finance entered. */
export const travelLineFields = {
	travelCategory: z.enum(TRAVEL_CATEGORIES).nullable().describe('Travel category of a portal line'),
	transportKind: z.enum(TRAVEL_TRANSPORT_KINDS).nullable().describe('Kind of transport, only on a `transport` line'),
	nights: z.number().int().nullable().describe('Number of nights, only on an `accommodation` line'),
	isOverLimit: z.boolean().describe('The line exceeds its travel limit; `overLimitReason` then explains why'),
	limitAmount: docMoney('Travel limit that applied to the line, in IDR minor units').nullable(),
	overLimitReason: z.string().nullable().describe('Why the line exceeds its limit'),
	receiptStorageKey: z.string().nullable().describe('Storage key of the receipt photo'),
	receiptFileName: z.string().nullable().describe('File name of the receipt photo'),
	receiptContentType: z.string().nullable().describe('Content type of the receipt photo'),
};

/** An expense claim header row (`finance.expense_claims`). */
export const expenseClaimSchema = z
	.object({
		id: docId('Expense claim id'),
		organizationId: z.string().nullable(),
		code: z.string().describe('Claim number'),
		employeeId: docId('Employee the claim is for').nullable(),
		projectId: docId('Project the costs belong to').nullable(),
		claimDate: docDate('Claim date; also the date of the approval journal').nullable(),
		totalAmount: docMoney('Sum of the lines (amount plus tax), in IDR minor units; derived by the server'),
		currencyCode: z.string().describe('Always `IDR`'),
		status: docEnum(EXPENSE_CLAIM_STATUSES, '`draft → submitted → approved` or `rejected` (back to `draft` when edited); `cancelled` from `draft` or `submitted`. `paid` is never reached by these routes'),
		submittedBy: docUserId().nullable(),
		submittedAt: docTimestamp().nullable(),
		approvedBy: docUserId().nullable(),
		approvedAt: docTimestamp().nullable(),
		paymentId: docId('Payment that paid the claim; always null for now').nullable(),
		notes: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'ExpenseClaim' })
	.describe('An employee expense claim');

/** One claim line (`finance.expense_claim_items`) with the receipt link. */
export const expenseClaimItemSchema = z
	.object({
		id: docId('Line id'),
		organizationId: z.string().nullable(),
		expenseClaimId: docId('Owning claim'),
		expenseDate: docDate('Day the expense was incurred').nullable(),
		categoryCode: z.string().nullable().describe('Expense account code the line is posted to'),
		description: z.string().nullable(),
		amount: docMoney('Amount before tax, in IDR minor units'),
		taxAmount: docMoney('Input tax of the line'),
		currencyCode: z.string().describe('Always `IDR`'),
		receiptDocumentId: docId('Receipt document; not used yet').nullable(),
		...travelLineFields,
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		receiptUrl: z.string().nullable().describe('Short-lived (10 minutes) link to the receipt photo; null when the line has none'),
	})
	.meta({ id: 'ExpenseClaimItem' })
	.describe('An expense claim line');

/** `data` of the routes that return a claim with its lines. */
export const expenseClaimDetailSchema = z
	.object({
		...expenseClaimSchema.shape,
		items: z.array(expenseClaimItemSchema),
		journalEntry: z
			.object({
				id: docId('Journal entry id'),
				code: z.string().describe('Journal entry number'),
				entryDate: docDate().nullable(),
			})
			.nullable()
			.describe('The accrual entry posted on approval; null until then'),
	})
	.meta({ id: 'ExpenseClaimDetail' })
	.describe('An expense claim with its lines and its accrual journal');
