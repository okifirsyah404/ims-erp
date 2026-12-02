import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import type { TExpenseClaimSelect } from '@drizzle/schemas/finance.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import {
	expenseClaimCreateSchema,
	expenseClaimListQuerySchema,
	expenseClaimUpdateSchema,
} from '../contracts/expense.contract';
import { expenseClaimDetailSchema, expenseClaimSchema } from '../contracts/expense-response.contract';
import { ledgerIdParamSchema } from '../contracts/ledger.contract';
import { EXPENSE_CLAIM_SERVICE_TOKEN } from '../constants/di';
import type { ExpenseClaimService, TExpenseClaimDetail } from '../services/expense-claim.service';

/** Drift guard: each documented response must match what the service returns. */
export type TExpenseDocs = [
	AssertDoc<DocFits<TExpenseClaimSelect, typeof expenseClaimSchema>>,
	AssertDoc<DocFits<TExpenseClaimDetail, typeof expenseClaimDetailSchema>>,
];

/** What the claim routes that look a claim up by id answer. */
const CLAIM_NOT_FOUND = 'The expense claim does not exist (`accounting.expenseClaimNotFound`)';

/** The employee rule of create and update. */
const EMPLOYEE_INVALID = 'The employee does not exist, is terminated or belongs to another organization (`accounting.expenseClaimEmployeeInvalid`)';

/**
 * REST controller for employee expense claims (ERP-0013).
 *
 * @remarks
 * The workflow is `draft → submitted → approved|rejected`, with
 * `cancelled` reachable from `draft`/`submitted`. `approve` is the ledger
 * event (`expense_claim:approve`); posting a claim is deferred, so `paid` is
 * never reached by these routes.
 */
export class ExpenseController {
	/** Builds the Elysia plugin mounting `/expenses*`. */
	static plugin() {
		const claims = container.resolve<ExpenseClaimService>(
			EXPENSE_CLAIM_SERVICE_TOKEN,
		);

		const ctxOf = (erp: ErpContext) => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
		});

		return domainPlugin({
			name: 'expense-claims',
			prefix: '/finance',
			tags: ['Accounting'],
			guards: 'erp',
		})
			.get(
				'/expenses',
				async ({ query, erp }) =>
					okPaginated(
						await claims.list({
							organizationId: erp.organizationId,
							...expenseClaimListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['expense_claim:read'] },
					detail: routeDoc({
						summary: 'List expense claims',
						description:
							'Paginated employee expense claims of the organization, filterable by status, employee and claim date range, searchable by claim code. Rows are the claim headers without their lines.',
						permission: ['expense_claim:read'],
						query: expenseClaimListQuerySchema,
						response: expenseClaimSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/expenses/:id',
				async ({ params, erp }) =>
					ok(
						await claims.detail(
							erp.organizationId,
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['expense_claim:read'] },
					detail: routeDoc({
						summary: 'Get an expense claim',
						description:
							'One expense claim with its lines (each with a short-lived receipt link when a photo was uploaded) and, once approved, its accrual journal.',
						permission: ['expense_claim:read'],
						params: ledgerIdParamSchema,
						response: expenseClaimDetailSchema,
						errors: { 404: CLAIM_NOT_FOUND },
					}),
				},
			)
			.post(
				'/expenses',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await claims.create(
								ctxOf(erp),
								expenseClaimCreateSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['expense_claim:create'] },
					detail: routeDoc({
						summary: 'Create an expense claim',
						description:
							'Creates a `draft` claim with its lines. The claim number is allocated in the same transaction and `totalAmount` is the sum of the lines (amount plus tax). Nothing is posted until the claim is approved.',
						permission: ['expense_claim:create'],
						body: expenseClaimCreateSchema,
						response: expenseClaimDetailSchema,
						status: 201,
						successDescription: 'The draft claim with its lines',
						errors: {
							404: 'The project does not exist (`accounting.budgetProjectNotFound`)',
							422: EMPLOYEE_INVALID,
						},
					}),
				},
			)
			.patch(
				'/expenses/:id',
				async ({ params, body, erp }) =>
					ok(
						await claims.update(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							expenseClaimUpdateSchema.parse(body),
						),
					),
				{
					erp: { permission: ['expense_claim:update'] },
					detail: routeDoc({
						summary: 'Edit an expense claim',
						description:
							'Edits a `draft` or `rejected` claim; at least one field is required. When `items` is sent ALL lines are replaced and the total is recomputed. Editing a rejected claim returns it to `draft`.',
						permission: ['expense_claim:update'],
						params: ledgerIdParamSchema,
						body: expenseClaimUpdateSchema,
						response: expenseClaimDetailSchema,
						successDescription: 'The updated claim with its lines',
						errors: {
							404: `${CLAIM_NOT_FOUND}, or the project does not exist (\`accounting.budgetProjectNotFound\`)`,
							409: 'The claim is not a draft or rejected (`accounting.expenseClaimNotDraft`)',
							422: EMPLOYEE_INVALID,
						},
					}),
				},
			)
			.post(
				'/expenses/:id/submit',
				async ({ params, erp }) =>
					ok(await claims.submit(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['expense_claim:submit'] },
					detail: routeDoc({
						summary: 'Submit an expense claim',
						description:
							'`draft` or `rejected` → `submitted`. The claim needs at least one line and a positive total. A claim with a project is checked against the project budget. Nothing is posted.',
						permission: ['expense_claim:submit'],
						params: ledgerIdParamSchema,
						response: expenseClaimSchema,
						successDescription: 'The submitted claim',
						errors: {
							404: CLAIM_NOT_FOUND,
							409: 'The claim is not a draft or rejected (`accounting.expenseClaimInvalidTransition`)',
							422: 'The claim has no line or a zero total (`accounting.expenseClaimEmpty`), or it would exceed the budget of its project, which blocks overruns (`accounting.budgetExceeded`)',
						},
					}),
				},
			)
			.post(
				'/expenses/:id/approve',
				async ({ params, erp }) =>
					ok(await claims.approve(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['expense_claim:approve'] },
					detail: routeDoc({
						summary: 'Approve an expense claim',
						description:
							'`submitted` → `approved`. Posts the accrual journal in the same transaction: Dr one expense account per line category (with the claim project), Dr input tax, Cr claims payable, dated the claim date. Travel lines of a project claim become project costs of the employee. Paying the claim is not part of this route.',
						permission: ['expense_claim:approve'],
						params: ledgerIdParamSchema,
						response: expenseClaimSchema,
						successDescription: 'The approved claim',
						errors: {
							404: `${CLAIM_NOT_FOUND}, or no accounting period exists for the claim date (\`accounting.periodNotFound\`)`,
							409: 'The claim is not submitted (`accounting.expenseClaimInvalidTransition`), or the period of the claim date is closed (`accounting.periodLocked`)',
							422: 'A line has no category or its account is not an active postable expense account (`accounting.expenseClaimAccountInvalid`), or the claim has no line (`accounting.expenseClaimEmpty`)',
						},
					}),
				},
			)
			.post(
				'/expenses/:id/reject',
				async ({ params, erp }) =>
					ok(await claims.reject(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['expense_claim:reject'] },
					detail: routeDoc({
						summary: 'Reject an expense claim',
						description:
							'`submitted` → `rejected`. The claim can be edited and submitted again. Nothing was posted, so there is no journal impact.',
						permission: ['expense_claim:reject'],
						params: ledgerIdParamSchema,
						response: expenseClaimSchema,
						successDescription: 'The rejected claim',
						errors: {
							404: CLAIM_NOT_FOUND,
							409: 'The claim is not submitted (`accounting.expenseClaimInvalidTransition`)',
						},
					}),
				},
			)
			.post(
				'/expenses/:id/cancel',
				async ({ params, erp }) =>
					ok(await claims.cancel(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['expense_claim:cancel'] },
					detail: routeDoc({
						summary: 'Cancel an expense claim',
						description: '`draft` or `submitted` → `cancelled`. Nothing was posted, so there is no journal impact.',
						permission: ['expense_claim:cancel'],
						params: ledgerIdParamSchema,
						response: expenseClaimSchema,
						successDescription: 'The cancelled claim',
						errors: {
							404: CLAIM_NOT_FOUND,
							409: 'The claim is not a draft or submitted (`accounting.expenseClaimInvalidTransition`)',
						},
					}),
				},
			);
	}
}
