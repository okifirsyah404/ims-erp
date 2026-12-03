import type { ErpContext } from '@authorization/elysia-auth';
import type { TEmployeeAdvanceSelect, TExpenseSettlementSelect } from '@drizzle/schemas/finance.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { parseRoleList } from '@ims-erp/common';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { EMPLOYEE_ADVANCE_SERVICE_TOKEN } from '../constants/di';
import {
	advanceCreateSchema,
	advanceListQuerySchema,
	settlementCreateSchema,
	type TSettlementDetail,
} from '../contracts/employee-advance.contract';
import {
	advanceRecordSchema,
	advanceSettlementDetailSchema,
	advanceSettlementSchema,
} from '../contracts/employee-advance-response.contract';

/** Drift guard: each documented response must match what the service returns. */
export type TEmployeeAdvanceDocs = [
	AssertDoc<DocFits<TEmployeeAdvanceSelect, typeof advanceRecordSchema>>,
	AssertDoc<DocFits<TExpenseSettlementSelect, typeof advanceSettlementSchema>>,
	AssertDoc<DocFits<TSettlementDetail, typeof advanceSettlementDetailSchema>>,
];

const idSchema = z.object({ id: z.uuid().describe('Record id') });

const ADVANCE_NOT_FOUND = 'The advance does not exist (`accounting.advanceNotFound`)';
const SETTLEMENT_NOT_FOUND = 'The settlement does not exist (`accounting.settlementNotFound`)';
const SELF_APPROVAL =
	'The caller requested or submitted this document and is not the owner (`accounting.advanceSameActor`); shown with the guard 403';
/** The eligibility rules of an advance (KL-10, FU12), checked on create and on submit. */
const ELIGIBILITY =
	'The employee does not exist, is terminated or belongs to another organization (`accounting.expenseClaimEmployeeInvalid`), has no open task in an active project (`accounting.advanceNoActiveTask`), or still holds a disbursed, unsettled advance (`accounting.advanceUnsettled`)';

/**
 * Employee advances (`/finance/advances`) and their settlements
 * (`/finance/settlements`), ERP-0144. Permissions from the existing
 * `advance` and `settlement` resources; disbursement and pay-out happen in
 * `payment` (allocations `employee_advance` / `expense_settlement`). M09-7:
 * a settlement is approved in one step (no verify route, RO5); both
 * approvals follow K1, so the actor's membership roles go to the service.
 * The employee portal's own advance routes live in PH-PORTAL.
 */
export class EmployeeAdvanceController {
	static plugin() {
		const service = container.resolve(EMPLOYEE_ADVANCE_SERVICE_TOKEN);
		const ctxOf = (erp: ErpContext) => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
			roles: parseRoleList(erp.member.role),
			actorEmail: erp.session.user.email ?? null,
		});
		const id = (params: unknown) => idSchema.parse(params).id;

		return domainPlugin({ name: 'finance-advances', prefix: '/finance', tags: ['Finance'], guards: 'erp' })
			.get('/advances', async ({ query, erp }) => okPaginated(await service.listAdvances(erp.organizationId, advanceListQuerySchema.parse(query))), {
				erp: { permission: ['advance:read'] },
				detail: routeDoc({
					summary: 'List employee advances',
					description: 'Paginated employee advances of the organization, optionally filtered by status or employee.',
					permission: ['advance:read'],
					query: advanceListQuerySchema,
					response: advanceRecordSchema,
					paginated: true,
				}),
			})
			.get('/advances/:id', async ({ params, erp }) => ok(await service.getAdvance(erp.organizationId, id(params))), {
				erp: { permission: ['advance:read'] },
				detail: routeDoc({
					summary: 'Get an employee advance',
					description: 'One employee advance.',
					permission: ['advance:read'],
					params: idSchema,
					response: advanceRecordSchema,
					errors: { 404: ADVANCE_NOT_FOUND },
				}),
			})
			.post(
				'/advances',
				async ({ body, erp, status }) => status(201, created(await service.createAdvance(ctxOf(erp), advanceCreateSchema.parse(body)))),
				{
					erp: { permission: ['advance:create'] },
					detail: routeDoc({
						summary: 'Request an employee advance',
						description:
							'Creates a `draft` advance for an employee (KL-10: the employee needs an open task in an active project, in the given project when there is one; FU12: no other advance of theirs may be disbursed and unsettled). The advance number is allocated in the same transaction. Nothing is posted.',
						permission: ['advance:create'],
						body: advanceCreateSchema,
						response: advanceRecordSchema,
						status: 201,
						successDescription: 'The draft advance',
						errors: { 422: ELIGIBILITY },
					}),
				},
			)
			.post('/advances/:id/submit', async ({ params, erp }) => ok(await service.submitAdvance(ctxOf(erp), id(params))), {
				erp: { permission: ['advance:submit'] },
				detail: routeDoc({
					summary: 'Submit an employee advance',
					description: '`draft` → `submitted`. The eligibility rules (open task, no unsettled advance) are checked again because the task may be done by now.',
					permission: ['advance:submit'],
					params: idSchema,
					response: advanceRecordSchema,
					successDescription: 'The submitted advance',
					errors: {
						404: ADVANCE_NOT_FOUND,
						409: 'The advance is not a draft (`accounting.advanceTransition`)',
						422: ELIGIBILITY,
					},
				}),
			})
			.post('/advances/:id/approve', async ({ params, erp }) => ok(await service.approveAdvance(ctxOf(erp), id(params))), {
				erp: { permission: ['advance:approve'] },
				detail: routeDoc({
					summary: 'Approve an employee advance',
					description:
						'`submitted` → `approved`, under the maker-checker rule K1: someone other than the requester approves, or the owner approves their own, which is audited as `cash_advance.approved` with `self_approved`. Disbursement is a payment, not part of this route.',
					permission: ['advance:approve'],
					params: idSchema,
					response: advanceRecordSchema,
					successDescription: 'The approved advance',
					errors: {
						403: SELF_APPROVAL,
						404: ADVANCE_NOT_FOUND,
						409: 'The advance is not submitted (`accounting.advanceTransition`)',
					},
				}),
			})
			.post('/advances/:id/cancel', async ({ params, erp }) => ok(await service.cancelAdvance(ctxOf(erp), id(params))), {
				erp: { permission: ['advance:reject'] },
				detail: routeDoc({
					summary: 'Reject or cancel an employee advance',
					description:
						'`draft`, `submitted` or `approved` → `cancelled`. Ends the advance before disbursement; a disbursed advance cannot be cancelled.',
					permission: ['advance:reject'],
					params: idSchema,
					response: advanceRecordSchema,
					successDescription: 'The cancelled advance',
					errors: {
						404: ADVANCE_NOT_FOUND,
						409: 'The advance is already disbursed, settled or cancelled (`accounting.advanceTransition`)',
					},
				}),
			})
			.get(
				'/settlements',
				async ({ query, erp }) => okPaginated(await service.listSettlements(erp.organizationId, advanceListQuerySchema.parse(query))),
				{
					erp: { permission: ['settlement:read'] },
					detail: routeDoc({
						summary: 'List advance settlements',
						description: 'Paginated advance settlements (headers without lines), optionally filtered by status or employee.',
						permission: ['settlement:read'],
						query: advanceListQuerySchema,
						response: advanceSettlementSchema,
						paginated: true,
					}),
				},
			)
			.get('/settlements/:id', async ({ params, erp }) => ok(await service.getSettlement(erp.organizationId, id(params))), {
				erp: { permission: ['settlement:read'] },
				detail: routeDoc({
					summary: 'Get an advance settlement',
					description: 'One settlement with its lines; each line carries a short-lived receipt link when a photo was uploaded.',
					permission: ['settlement:read'],
					params: idSchema,
					response: advanceSettlementDetailSchema,
					errors: { 404: SETTLEMENT_NOT_FOUND },
				}),
			})
			.post(
				'/settlements',
				async ({ body, erp, status }) => status(201, created(await service.createSettlement(ctxOf(erp), settlementCreateSchema.parse(body)))),
				{
					erp: { permission: ['settlement:create'] },
					detail: routeDoc({
						summary: 'Settle an advance with expenses',
						description:
							'Creates a `draft` settlement of a disbursed advance with expense lines. The advance must be `disbursed` and have no other draft or submitted settlement. `totalAmount` is the sum of the lines (amount plus tax); the number is allocated in the same transaction. Nothing is posted until approval.',
						permission: ['settlement:create'],
						body: settlementCreateSchema,
						response: advanceSettlementDetailSchema,
						status: 201,
						successDescription: 'The draft settlement with its lines',
						errors: {
							404: ADVANCE_NOT_FOUND,
							422: 'A line account is not an active postable expense account (`accounting.expenseClaimAccountInvalid`), or the advance is not disbursed or has another open settlement (`accounting.settlementAdvanceInvalid`)',
						},
					}),
				},
			)
			.post('/settlements/:id/submit', async ({ params, erp }) => ok(await service.submitSettlement(ctxOf(erp), id(params))), {
				erp: { permission: ['settlement:submit'] },
				detail: routeDoc({
					summary: 'Submit an advance settlement',
					description: '`draft` → `submitted`; records the submitter, who cannot approve it unless they are the owner.',
					permission: ['settlement:submit'],
					params: idSchema,
					response: advanceSettlementSchema,
					successDescription: 'The submitted settlement',
					errors: {
						404: SETTLEMENT_NOT_FOUND,
						409: 'The settlement is not a draft (`accounting.advanceTransition`)',
					},
				}),
			})
			.post('/settlements/:id/approve', async ({ params, erp }) => ok(await service.approveSettlement(ctxOf(erp), id(params))), {
				erp: { permission: ['settlement:approve'] },
				detail: routeDoc({
					summary: 'Approve an advance settlement',
					description:
						'`submitted` → `approved` in one step (no verify step). Under K1 the submitter approves only as the owner (audited as `expense_settlement.approved` with `self_approved`). Posts the settlement journal in one transaction: Dr expenses (with the project) and input tax / Cr employee advance up to the open balance of the advance / Cr claims payable for the rest, which a payment then pays out. Raises the advance `settledAmount` (the advance becomes `settled` when it reaches the amount) and records the travel lines as project costs.',
					permission: ['settlement:approve'],
					params: idSchema,
					response: advanceSettlementSchema,
					successDescription: 'The approved settlement',
					errors: {
						403: SELF_APPROVAL,
						404: `${SETTLEMENT_NOT_FOUND}, its advance does not exist (\`accounting.advanceNotFound\`), or no accounting period exists for the settlement date (\`accounting.periodNotFound\`)`,
						409: 'The settlement is not submitted (`accounting.advanceTransition`), or the period of the settlement date is closed (`accounting.periodLocked`)',
						422: 'The advance is no longer disbursed (`accounting.settlementAdvanceInvalid`), a line account is invalid (`accounting.expenseClaimAccountInvalid`), or a posting rule is missing (`accounting.postingRuleNotFound`)',
					},
				}),
			})
			.post('/settlements/:id/reject', async ({ params, erp }) => ok(await service.rejectSettlement(ctxOf(erp), id(params))), {
				erp: { permission: ['settlement:reject'] },
				detail: routeDoc({
					summary: 'Reject an advance settlement',
					description: '`submitted` → `rejected`. Nothing was posted. The advance stays disbursed and can be settled again.',
					permission: ['settlement:reject'],
					params: idSchema,
					response: advanceSettlementSchema,
					successDescription: 'The rejected settlement',
					errors: {
						404: SETTLEMENT_NOT_FOUND,
						409: 'The settlement is not submitted (`accounting.advanceTransition`)',
					},
				}),
			})
			.post('/settlements/:id/cancel', async ({ params, erp }) => ok(await service.cancelSettlement(ctxOf(erp), id(params))), {
				erp: { permission: ['settlement:update'] },
				detail: routeDoc({
					summary: 'Cancel an advance settlement',
					description: '`draft` → `cancelled`. A submitted settlement is rejected instead, not cancelled.',
					permission: ['settlement:update'],
					params: idSchema,
					response: advanceSettlementSchema,
					successDescription: 'The cancelled settlement',
					errors: {
						404: SETTLEMENT_NOT_FOUND,
						409: 'The settlement is not a draft (`accounting.advanceTransition`)',
					},
				}),
			});
	}
}
