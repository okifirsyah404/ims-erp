import type { ErpContext } from '@authorization/elysia-auth';
import type { TProjectBudgetLineSelect, TProjectBudgetSelect } from '@drizzle/schemas/finance.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok } from '@http/response';
import { container } from 'tsyringe';
import { PROJECT_BUDGET_SERVICE_TOKEN } from '../constants/di';
import {
	budgetCheckQuerySchema,
	budgetCreateSchema,
	budgetIdParamSchema,
	budgetLinesSchema,
	budgetModeSchema,
	budgetProjectParamSchema,
	type TBudgetCheck,
} from '../contracts/project-budget.contract';
import {
	projectBudgetCheckSchema,
	projectBudgetLineSchema,
	projectBudgetReportSchema,
	projectBudgetVersionSchema,
	projectBudgetViewSchema,
} from '../contracts/project-budget-response.contract';
import type { ProjectBudgetService } from '../services/project-budget.service';

/** `/docs` must match what the service returns. */
export type TProjectBudgetDocs = [
	AssertDoc<DocFits<TProjectBudgetSelect, typeof projectBudgetViewSchema>>,
	AssertDoc<DocFits<TProjectBudgetLineSelect, typeof projectBudgetLineSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<ProjectBudgetService['versions']>>[number], typeof projectBudgetVersionSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<ProjectBudgetService['report']>>, typeof projectBudgetReportSchema>>,
	AssertDoc<DocFits<TBudgetCheck | null | { blocked: boolean; message: string }, typeof projectBudgetCheckSchema>>,
];

const PROJECT_NOT_FOUND = 'The project does not exist (`accounting.budgetProjectNotFound`)';
const BUDGET_NOT_FOUND = 'Budget version not found in this organization (`accounting.budgetNotFound`)';
const NOT_DRAFT = 'Only a draft version can be changed (`accounting.budget.notDraft`)';

/**
 * Project budgets (`/finance/project-budgets`, ERP-0146). Reading needs
 * `project:read`; maintaining versions needs `journal:approve` (finance
 * controls the budget, like the other ledger approvals).
 */
export class ProjectBudgetController {
	static plugin() {
		const service = container.resolve(PROJECT_BUDGET_SERVICE_TOKEN);
		const ctxOf = (erp: ErpContext) => ({ organizationId: erp.organizationId, actorUserId: erp.session.user.id });

		return domainPlugin({ name: 'finance-project-budgets', prefix: '/finance/project-budgets', tags: ['Finance'], guards: 'erp' })
			.get('/check', async ({ query }) => {
				const input = budgetCheckQuerySchema.parse(query);
				return ok(await service.check({ ...input, amount: input.amount }).catch((error: Error) => ({ blocked: true, message: error.message })));
			}, {
				erp: { permission: ['project:read'] },
				detail: routeDoc({
					summary: 'Check an amount against a project budget',
					description:
						"UI pre-check: whether an amount fits the active budget of the project (budget minus posted actuals minus open purchase-order commitments). Never answers an error for an over-budget amount: with a blocking budget it answers `{ blocked: true, message }`; otherwise the figures with `exceeded`. `data` is null when the project has no active budget. The check is not recorded.",
					permission: ['project:read'],
					query: budgetCheckQuerySchema,
					response: projectBudgetCheckSchema,
				}),
			})
			.get('/projects/:projectId', async ({ params, erp }) => ok(await service.versions(erp.organizationId, budgetProjectParamSchema.parse(params).projectId)), {
				erp: { permission: ['project:read'] },
				detail: routeDoc({
					summary: 'List the budget versions of a project',
					description: 'Every budget version of the project, newest first, each with its lines (not paginated).',
					permission: ['project:read'],
					params: budgetProjectParamSchema,
					response: projectBudgetVersionSchema.array(),
					errors: { 404: PROJECT_NOT_FOUND },
				}),
			})
			.get('/projects/:projectId/report', async ({ params, erp }) => ok(await service.report(erp.organizationId, budgetProjectParamSchema.parse(params).projectId)), {
				erp: { permission: ['project:read'] },
				detail: routeDoc({
					summary: 'Budget against actual of a project',
					description:
						"Budget against actual per account and month of the project's active version, plus the commitment (approved purchase orders not yet billed) and the totals with what is still available. A project without an active budget answers `budget: null` and shows the actuals only.",
					permission: ['project:read'],
					params: budgetProjectParamSchema,
					response: projectBudgetReportSchema,
					errors: { 404: PROJECT_NOT_FOUND },
				}),
			})
			.post(
				'/projects/:projectId',
				async ({ params, body, erp, status }) =>
					status(201, created(await service.createVersion(ctxOf(erp), budgetProjectParamSchema.parse(params).projectId, budgetCreateSchema.parse(body ?? {})))),
				{
					erp: { permission: ['journal:approve'] },
					detail: routeDoc({
						summary: 'Start a draft budget version',
						description:
							'Creates the next version of the project budget as a draft, with the control mode and notes given. By default it copies the lines of the active version. A project has at most one draft: finish or replace it before starting another. The body may be empty (defaults apply).',
						permission: ['journal:approve'],
						params: budgetProjectParamSchema,
						body: budgetCreateSchema,
						bodyOptional: true,
						status: 201,
						response: projectBudgetViewSchema,
						successDescription: 'The new draft version',
						errors: { 404: PROJECT_NOT_FOUND, 409: 'The project already has a draft version (`accounting.budget.draftExists`)' },
					}),
				},
			)
			.put('/:id/lines', async ({ params, body, erp }) => ok(await service.replaceLines(ctxOf(erp), budgetIdParamSchema.parse(params).id, budgetLinesSchema.parse(body).lines)), {
				erp: { permission: ['journal:approve'] },
				detail: routeDoc({
					summary: 'Replace the lines of a draft version',
					description: 'Replaces ALL lines of a draft version with the given set and answers the saved lines. Active and superseded versions cannot be changed. One line per account and month.',
					permission: ['journal:approve'],
					params: budgetIdParamSchema,
					body: budgetLinesSchema,
					response: projectBudgetLineSchema.array(),
					errors: {
						404: BUDGET_NOT_FOUND,
						409: `${NOT_DRAFT}, or an account appears twice for the same month (\`accounting.budget.duplicateLine\`)`,
					},
				}),
			})
			.post('/:id/activate', async ({ params, erp }) => ok(await service.activate(ctxOf(erp), budgetIdParamSchema.parse(params).id)), {
				erp: { permission: ['journal:approve'] },
				detail: routeDoc({
					summary: 'Activate a draft budget version',
					description:
						'Activates the draft in one transaction: the previous active version of the project becomes `superseded` and the draft becomes `active` (with who and when). From then on the budget check (purchase-order approval, expense-claim submission, project cost entry) uses it.',
					permission: ['journal:approve'],
					params: budgetIdParamSchema,
					response: projectBudgetViewSchema,
					successDescription: 'The activated version',
					errors: { 404: BUDGET_NOT_FOUND, 409: NOT_DRAFT },
				}),
			})
			.patch('/:id/mode', async ({ params, body, erp }) => ok(await service.setControlMode(ctxOf(erp), budgetIdParamSchema.parse(params).id, budgetModeSchema.parse(body).controlMode)), {
				erp: { permission: ['journal:approve'] },
				detail: routeDoc({
					summary: 'Set the control mode of a budget version',
					description:
						'Switches a draft or active version between `warn` (an over-budget action goes through and the report shows the overrun) and `block` (the action is refused with 422 `accounting.budgetExceeded`). A superseded version cannot be changed.',
					permission: ['journal:approve'],
					params: budgetIdParamSchema,
					body: budgetModeSchema,
					response: projectBudgetViewSchema,
					errors: { 404: `${BUDGET_NOT_FOUND}; also answered for a superseded version` },
				}),
			});
	}
}
