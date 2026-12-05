import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { LEAVE_SERVICE_TOKEN } from '../constants/di';
import {
	balanceQuerySchema,
	decisionSchema,
	leaveBodySchema,
	leaveListQuerySchema,
	overtimeBodySchema,
	overtimeListQuerySchema,
	recordIdParamSchema,
} from '../contracts/hr-records.contract';
import { leaveBalanceSchema, leaveRequestSchema, leaveTypeSchema, overtimeRequestSchema } from '../contracts/leave-response.contract';
import type { TLeaveBalance, TLeaveView, TOvertimeView } from '../services/leave.service';
import type { TLeaveTypeSelect } from '@drizzle/schemas/human-resource.schema';
import { hrContext } from './hr-context';

/** `/docs` must match what the leave service returns. */
export type TLeaveDocs = [
	AssertDoc<DocFits<TLeaveTypeSelect, typeof leaveTypeSchema>>,
	AssertDoc<DocFits<TLeaveView, typeof leaveRequestSchema>>,
	AssertDoc<DocFits<TOvertimeView, typeof overtimeRequestSchema>>,
	AssertDoc<DocFits<TLeaveBalance, typeof leaveBalanceSchema>>,
];

const note = (body: unknown) => decisionSchema.parse(body ?? {}).note;

/** What every state-changing action on a request answers besides the guard's errors. */
const NOT_VISIBLE = 'The record does not exist or its employee is not visible to the caller';

/**
 * Leave and overtime (`/hr/leave*`, `/hr/overtime`, M08; decision of
 * 2026-11-07): HR records a request, someone else decides it
 * (`leave:approve|reject`, `overtime:approve|reject`). Only employees the
 * caller sees (ERP-0034 scope).
 */
export class LeaveController {
	static plugin() {
		const service = container.resolve(LEAVE_SERVICE_TOKEN);
		const context = hrContext();
		const id = (params: unknown) => recordIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'hr-leave', prefix: '/human-resources', tags: ['Human Resource'], guards: 'erp' })
			.get('/leave-types', async () => ok(await service.listTypes()), {
				erp: { permission: ['leave:read'] },
				detail: routeDoc({
					summary: 'List active leave types',
					description: 'The active leave types (annual leave, sick leave, …) ordered by code, for the request forms. Inactive types are not listed.',
					permission: ['leave:read'],
					response: leaveTypeSchema.array(),
				}),
			})
			.get('/leave', async ({ query, erp }) => okPaginated(await service.listLeave((await context(erp)).scope, leaveListQuerySchema.parse(query))), {
				erp: { permission: ['leave:read'] },
				detail: routeDoc({
					summary: 'List leave requests',
					description:
						'Leave requests of the employees the caller sees (company-level employees and those of the active organization; an application admin sees all), filtered by employee, status and month. Each row carries its employee and leave type.',
					permission: ['leave:read'],
					query: leaveListQuerySchema,
					response: leaveRequestSchema,
					paginated: true,
				}),
			})
			.get(
				'/leave/balances',
				async ({ query, erp }) => {
					const { employeeId, year } = balanceQuerySchema.parse(query);
					return ok(await service.balances((await context(erp)).scope, employeeId, year));
				},
				{
					erp: { permission: ['leave:read'] },
					detail: routeDoc({
						summary: 'Show the leave balances of an employee',
						description:
							'One entry per active quota leave type (annual leave, 12 days by default): the quota, the days of approved and of still-submitted requests starting in the year, and what remains.',
						permission: ['leave:read'],
						query: balanceQuerySchema,
						response: leaveBalanceSchema.array(),
						errors: { 404: 'The employee does not exist or is not visible to the caller (`hr.notFound.employee`)' },
					}),
				},
			)
			.post(
				'/leave',
				async ({ body, erp, status }) => {
					const ctx = await context(erp);
					return status(201, created(await service.createLeave(ctx.scope, ctx.actorUserId, leaveBodySchema.parse(body))));
				},
				{
					erp: { permission: ['leave:create'] },
					detail: routeDoc({
						summary: 'Record a leave request',
						description:
							'HR records a request on the employee’s behalf; it starts `submitted` and someone else decides it. Days are the dates of the range except Sundays. A quota type refuses a request beyond the year’s balance, counting submitted requests too.',
						permission: ['leave:create'],
						body: leaveBodySchema,
						response: leaveRequestSchema,
						status: 201,
						errors: {
							404: 'The employee or the leave type was not found (`hr.notFound.employee`, `hr.notFound.leaveType`)',
							409: 'The employee already has leave in these dates (`hr.leave.overlap`)',
							422: 'The employee is not active, is a freelance employee (no leave), the type is inactive, the end date is before the start, the range has no working day, or the quota is exceeded (`hr.employeeState.inactive`, `hr.freelance.leave`, `hr.leave.*`)',
						},
					}),
				},
			)
			.put(
				'/leave/:id',
				async ({ params, body, erp }) => ok(await service.updateLeave((await context(erp)).scope, id(params), leaveBodySchema.parse(body))),
				{
					erp: { permission: ['leave:create'] },
					detail: routeDoc({
						summary: 'Edit a submitted leave request',
						description: 'Replaces the fields of a request that is still `submitted`, with the same checks as creation (this request is left out of the overlap and quota counts).',
						permission: ['leave:create'],
						params: recordIdParamSchema,
						body: leaveBodySchema,
						response: leaveRequestSchema,
						errors: {
							404: `${NOT_VISIBLE}, or the leave type was not found (\`hr.notFound.leave\`, \`hr.notFound.leaveType\`)`,
							409: 'The employee already has leave in these dates (`hr.leave.overlap`)',
							422: 'The request is no longer `submitted` (`hr.requestState.edit`), the new employee is not active, or the dates, type or quota are invalid (`hr.leave.*`)',
						},
					}),
				},
			)
			.post(
				'/leave/:id/approve',
				async ({ params, body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.approveLeave(ctx.scope, ctx.actorUserId, id(params), note(body), ctx.roles, ctx.actorEmail));
				},
				{
					erp: { permission: ['leave:approve'] },
					detail: routeDoc({
						summary: 'Approve a leave request',
						description:
							'`submitted` -> `approved`. In one transaction the request’s days are written as attendance of the leave type. The employee is notified in-app (best effort). Whoever recorded the request cannot approve it, except the owner, whose self-approval is audited.',
						permission: ['leave:approve'],
						params: recordIdParamSchema,
						body: decisionSchema,
						bodyOptional: true,
						response: leaveRequestSchema,
						errors: {
							403: 'The caller recorded this request and is not the owner (`hr.selfDecision`)',
							404: NOT_VISIBLE,
							422: 'The request is not `submitted` (`hr.requestState.decide`)',
						},
					}),
				},
			)
			.post(
				'/leave/:id/reject',
				async ({ params, body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.rejectLeave(ctx.scope, ctx.actorUserId, id(params), note(body), ctx.roles));
				},
				{
					erp: { permission: ['leave:reject'] },
					detail: routeDoc({
						summary: 'Reject a leave request',
						description: '`submitted` -> `rejected`, with an optional note. The employee is notified in-app (best effort). Whoever recorded the request cannot reject it, except the owner.',
						permission: ['leave:reject'],
						params: recordIdParamSchema,
						body: decisionSchema,
						bodyOptional: true,
						response: leaveRequestSchema,
						errors: {
							403: 'The caller recorded this request and is not the owner (`hr.selfDecision`)',
							404: NOT_VISIBLE,
							422: 'The request is not `submitted` (`hr.requestState.decide`)',
						},
					}),
				},
			)
			.post(
				'/leave/:id/cancel',
				async ({ params, body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.cancelLeave(ctx.scope, ctx.actorUserId, id(params), note(body)));
				},
				{
					erp: { permission: ['leave:cancel'] },
					detail: routeDoc({
						summary: 'Cancel a leave request',
						description: '`submitted` or `approved` -> `cancelled`. Cancelling an approved leave removes the attendance days it wrote, in the same transaction.',
						permission: ['leave:cancel'],
						params: recordIdParamSchema,
						body: decisionSchema,
						bodyOptional: true,
						response: leaveRequestSchema,
						errors: {
							404: NOT_VISIBLE,
							422: 'The request is already rejected or cancelled (`hr.requestState.cancel`)',
						},
					}),
				},
			)
			.get('/overtime', async ({ query, erp }) => okPaginated(await service.listOvertime((await context(erp)).scope, overtimeListQuerySchema.parse(query))), {
				erp: { permission: ['overtime:read'] },
				detail: routeDoc({
					summary: 'List overtime records',
					description: 'Overtime requests of the employees the caller sees, filtered by employee, status and month. Each row carries its employee.',
					permission: ['overtime:read'],
					query: overtimeListQuerySchema,
					response: overtimeRequestSchema,
					paginated: true,
				}),
			})
			.post(
				'/overtime',
				async ({ body, erp, status }) => {
					const ctx = await context(erp);
					return status(201, created(await service.createOvertime(ctx.scope, ctx.actorUserId, overtimeBodySchema.parse(body))));
				},
				{
					erp: { permission: ['overtime:create'] },
					detail: routeDoc({
						summary: 'Record overtime',
						description: 'HR records overtime for an active employee; it starts `submitted` and someone else decides it. Freelance employees have no overtime (their field days are paid as freelance days).',
						permission: ['overtime:create'],
						body: overtimeBodySchema,
						response: overtimeRequestSchema,
						status: 201,
						errors: {
							404: 'The employee does not exist or is not visible to the caller (`hr.notFound.employee`)',
							422: 'The employee is not active or is a freelance employee (`hr.employeeState.inactive`, `hr.freelance.overtime`)',
						},
					}),
				},
			)
			.put(
				'/overtime/:id',
				async ({ params, body, erp }) => ok(await service.updateOvertime((await context(erp)).scope, id(params), overtimeBodySchema.parse(body))),
				{
					erp: { permission: ['overtime:create'] },
					detail: routeDoc({
						summary: 'Edit a submitted overtime record',
						description: 'Replaces the fields of an overtime record that is still `submitted`.',
						permission: ['overtime:create'],
						params: recordIdParamSchema,
						body: overtimeBodySchema,
						response: overtimeRequestSchema,
						errors: {
							404: NOT_VISIBLE,
							422: 'The record is no longer `submitted` (`hr.requestState.edit`) or the new employee is not active (`hr.employeeState.inactive`)',
						},
					}),
				},
			)
			.post(
				'/overtime/:id/approve',
				async ({ params, body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.approveOvertime(ctx.scope, ctx.actorUserId, id(params), note(body), ctx.roles, ctx.actorEmail));
				},
				{
					erp: { permission: ['overtime:approve'] },
					detail: routeDoc({
						summary: 'Approve overtime',
						description:
							'`submitted` -> `approved`. Approved hours feed the overtime pay of the salary summary. The employee is notified in-app (best effort). Whoever recorded the record cannot approve it, except the owner, whose self-approval is audited.',
						permission: ['overtime:approve'],
						params: recordIdParamSchema,
						body: decisionSchema,
						bodyOptional: true,
						response: overtimeRequestSchema,
						errors: {
							403: 'The caller recorded this record and is not the owner (`hr.selfDecision`)',
							404: NOT_VISIBLE,
							422: 'The record is not `submitted` (`hr.requestState.decide`)',
						},
					}),
				},
			)
			.post(
				'/overtime/:id/reject',
				async ({ params, body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.rejectOvertime(ctx.scope, ctx.actorUserId, id(params), note(body), ctx.roles));
				},
				{
					erp: { permission: ['overtime:reject'] },
					detail: routeDoc({
						summary: 'Reject overtime',
						description: '`submitted` -> `rejected`, with an optional note. The employee is notified in-app (best effort). Whoever recorded the record cannot reject it, except the owner.',
						permission: ['overtime:reject'],
						params: recordIdParamSchema,
						body: decisionSchema,
						bodyOptional: true,
						response: overtimeRequestSchema,
						errors: {
							403: 'The caller recorded this record and is not the owner (`hr.selfDecision`)',
							404: NOT_VISIBLE,
							422: 'The record is not `submitted` (`hr.requestState.decide`)',
						},
					}),
				},
			)
			.post(
				'/overtime/:id/cancel',
				async ({ params, body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.cancelOvertime(ctx.scope, ctx.actorUserId, id(params), note(body)));
				},
				{
					erp: { permission: ['overtime:cancel'] },
					detail: routeDoc({
						summary: 'Cancel overtime',
						description: '`submitted` or `approved` -> `cancelled`; cancelled overtime no longer counts towards overtime pay.',
						permission: ['overtime:cancel'],
						params: recordIdParamSchema,
						body: decisionSchema,
						bodyOptional: true,
						response: overtimeRequestSchema,
						errors: {
							404: NOT_VISIBLE,
							422: 'The record is already rejected or cancelled (`hr.requestState.cancel`)',
						},
					}),
				},
			);
	}
}
