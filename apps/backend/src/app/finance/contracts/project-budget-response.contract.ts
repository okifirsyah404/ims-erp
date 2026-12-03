import { z } from 'zod';
import { docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the project budget routes (`/finance/project-budgets`) as
 * `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns (drizzle rows, JSON-encoded: dates as
 * ISO strings). The controller checks them against the service return types
 * with `AssertDoc<DocFits<.>>`. Nothing here validates a response.
 */

/** A row of `finance.project_budgets`: one version of a project's budget. */
export const projectBudgetViewSchema = z
	.object({
		id: docId('Budget version id'),
		organizationId: z.string().nullable().describe('Organization whose ledger the actuals come from'),
		projectId: docId('The project the budget is for').nullable(),
		version: z.number().int().describe('Version number, from 1 per project'),
		status: z.enum(['draft', 'active', 'superseded']).describe('One draft at most; activating it supersedes the previous active version'),
		controlMode: z.enum(['warn', 'block']).describe('`warn` lets an over-budget action through; `block` refuses it'),
		notes: z.string().nullable(),
		activatedBy: docUserId().nullable(),
		activatedAt: docTimestamp().nullable(),
		createdBy: docUserId().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'BudgetVersion' })
	.describe('A version of a project budget');

/** A row of `finance.project_budget_lines`: the budget of one account in one month. */
export const projectBudgetLineSchema = z
	.object({
		id: docId('Budget line id'),
		organizationId: z.string().nullable(),
		projectBudgetId: docId('The budget version the line belongs to'),
		accountId: docId('Expense account budgeted'),
		period: z.string().describe('Month, `YYYY-MM`'),
		amount: docMoney('Budgeted amount for the account and month'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'BudgetLine' })
	.describe('The budget of one account in one month');

/** `data` of `GET /finance/project-budgets/projects/:projectId`. */
export const projectBudgetVersionSchema = projectBudgetViewSchema
	.extend({ lines: projectBudgetLineSchema.array().describe('Lines of the version') })
	.meta({ id: 'BudgetVersionWithLines' })
	.describe('A budget version with its lines');

/** `data` of `GET /finance/project-budgets/projects/:projectId/report`. */
export const projectBudgetReportSchema = z
	.object({
		budget: projectBudgetViewSchema.nullable().describe('The active version; null when the project has none (then every `budget` below is zero)'),
		rows: z
			.array(
				z.object({
					accountId: docId('Expense account'),
					period: z.string().describe('Month, `YYYY-MM`'),
					budget: docMoney('Budgeted amount'),
					actual: docMoney('Posted movement of the account tagged with the project (debit minus credit)'),
				}),
			)
			.describe('Budget against actual per account and month, by month then account'),
		totals: z.object({
			budget: docMoney('Total of the active version'),
			actual: docMoney('Total posted movement'),
			commitment: docMoney('Approved purchase orders of the project not yet billed'),
			available: docMoney('budget - actual - commitment; negative is an overrun'),
		}),
	})
	.describe('Budget against actual for a project');

/** `data` of `GET /finance/project-budgets/check`. */
export const projectBudgetCheckSchema = z
	.union([
		z.object({
			budgetId: docId('The active budget checked against'),
			controlMode: z.enum(['warn', 'block']),
			budget: docMoney(),
			actual: docMoney(),
			commitment: docMoney(),
			available: docMoney('budget - actual - commitment'),
			amount: docMoney('The amount that was checked'),
			exceeded: z.boolean().describe('The amount is above `available`; with `warn` the action may go on, with `block` the answer is `blocked` instead'),
		}),
		z.object({
			blocked: z.boolean().describe('The check refused the amount (`block` mode and it exceeds the budget)'),
			message: z.string().describe('Why it was refused (English text)'),
		}),
	])
	.nullable()
	.describe('The budget figures; null when the project has no active budget; `{ blocked, message }` when a blocking budget refuses the amount');
