import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { SCHEDULE_SERVICE_TOKEN } from '../constants/di';
import { removedSchema } from '../contracts/attendance-response.contract';
import { recordIdParamSchema } from '../contracts/hr-records.contract';
import { scheduleBodySchema, scheduleBulkDeleteSchema, scheduleFillSchema, scheduleWeekQuerySchema } from '../contracts/schedule.contract';
import { scheduleBulkDeleteResultSchema, scheduleEntrySchema, scheduleFillResultSchema, scheduleWeekSchema } from '../contracts/schedule-response.contract';
import type { TScheduleView, TScheduleWeek } from '../services/schedule.service';
import { hrContext } from './hr-context';

/** Drift guard: the responses are the service's own types. */
export type TScheduleDocs = [
	AssertDoc<DocFits<TScheduleView, typeof scheduleEntrySchema>>,
	AssertDoc<DocFits<TScheduleWeek, typeof scheduleWeekSchema>>,
];

const scheduleIdSchema = z.object({ id: z.uuid().describe('Schedule cell id') });
const EMPLOYEE_NOT_VISIBLE = 'The employee does not exist or is not visible to the caller (`hr.notFound.employee`)';
const EMPLOYEE_INACTIVE = 'The employee is not active (`hr.employeeState.inactive`)';
const DUPLICATE = 'The employee already has a schedule on that date (`hr.schedule.duplicate`)';

/**
 * Employee work schedule (`/hr/schedule`, ERP-0118). Reading needs
 * `schedule:read`; a new cell or a fill `schedule:create`; editing
 * `schedule:update`; deleting (soft, one cell or many at once, U-16)
 * `schedule:delete`. Only employees the
 * caller sees (ERP-0034 scope).
 */
export class ScheduleController {
	static plugin() {
		const service = container.resolve(SCHEDULE_SERVICE_TOKEN);
		const context = hrContext();
		const id = (params: unknown) => recordIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'hr-schedules', prefix: '/human-resources/schedules', tags: ['Human Resource'], guards: 'erp' })
			.get('/week', async ({ query, erp }) => ok(await service.week((await context(erp)).scope, scheduleWeekQuerySchema.parse(query).start)), {
				erp: { permission: ['schedule:read'] },
				detail: routeDoc({
					summary: 'Get the week schedule grid',
					description:
						'The seven days from `start`, one row per employee the caller sees who works in that window (or already has a cell in it), each with one cell per date (`null` where nothing is scheduled). Not paginated.',
					permission: ['schedule:read'],
					query: scheduleWeekQuerySchema,
					response: scheduleWeekSchema,
				}),
			})
			.post(
				'/fill',
				async ({ body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.fill(ctx.scope, ctx.actorUserId, scheduleFillSchema.parse(body)));
				},
				{
					erp: { permission: ['schedule:create'] },
					detail: routeDoc({
						summary: 'Fill schedules from a weekly pattern',
						description:
							'Creates a shift for each date of `from`..`to` (at most 62 days) from a seven-day pattern, Monday first, for the chosen employees or, without `employeeIds`, for every visible active employee. Only days each employee works (hired, not yet terminated) are filled. Cells that already have a schedule are skipped, never overwritten, and counted in `skipped`.',
						permission: ['schedule:create'],
						body: scheduleFillSchema,
						response: scheduleFillResultSchema,
						errors: {
							404: EMPLOYEE_NOT_VISIBLE,
							422: `${EMPLOYEE_INACTIVE}, or the range covers more than 62 days (\`hr.schedule.rangeTooLong\`)`,
						},
					}),
				},
			)
			.post(
				'/bulk-delete',
				async ({ body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.bulkRemove(ctx.scope, { userId: ctx.actorUserId, email: ctx.actorEmail ?? null }, scheduleBulkDeleteSchema.parse(body)));
				},
				{
					erp: { permission: ['schedule:delete'] },
					detail: routeDoc({
						summary: 'Delete the schedules of several employees at once',
						description:
							'U-16: soft-deletes every live cell of the given employees between `from` and `to` (at most 62 days), in one transaction with a `schedule.bulk_deleted` audit entry (a failed audit write deletes nothing). With `dryRun: true` nothing is deleted and `removed` is the number of cells that would go, for the confirmation.',
						permission: ['schedule:delete'],
						body: scheduleBulkDeleteSchema,
						response: scheduleBulkDeleteResultSchema,
						errors: {
							404: EMPLOYEE_NOT_VISIBLE,
							422: 'The range covers more than 62 days (`hr.schedule.rangeTooLong`)',
						},
					}),
				},
			)
			.post(
				'',
				async ({ body, erp, status }) => {
					const ctx = await context(erp);
					return status(201, created(await service.create(ctx.scope, ctx.actorUserId, scheduleBodySchema.parse(body))));
				},
				{
					erp: { permission: ['schedule:create'] },
					detail: routeDoc({
						summary: 'Enter one schedule cell',
						description: 'Schedules one shift for an active employee on a date. A working day needs both times; a day off has neither (a violation is a validation error). An employee has at most one live cell per date.',
						permission: ['schedule:create'],
						body: scheduleBodySchema,
						response: scheduleEntrySchema,
						status: 201,
						successDescription: 'The new cell',
						errors: {
							404: EMPLOYEE_NOT_VISIBLE,
							409: DUPLICATE,
							422: EMPLOYEE_INACTIVE,
						},
					}),
				},
			)
			.put('/:id', async ({ params, body, erp }) => ok(await service.update((await context(erp)).scope, id(params), scheduleBodySchema.parse(body))), {
				erp: { permission: ['schedule:update'] },
				detail: routeDoc({
					summary: 'Edit one schedule cell',
					description: 'Replaces the employee, date and shift of one cell. Moving it onto an employee and date that already have a cell is refused; a different employee must be active.',
					permission: ['schedule:update'],
					params: scheduleIdSchema,
					body: scheduleBodySchema,
					response: scheduleEntrySchema,
					successDescription: 'The updated cell',
					errors: {
						404: 'The cell does not exist or its employee is not visible to the caller (`hr.notFound.schedule`), or the target employee is not visible (`hr.notFound.employee`)',
						409: DUPLICATE,
						422: EMPLOYEE_INACTIVE,
					},
				}),
			})
			.delete('/:id', async ({ params, erp }) => ok(await service.remove((await context(erp)).scope, id(params))), {
				erp: { permission: ['schedule:delete'] },
				detail: routeDoc({
					summary: 'Delete one schedule cell',
					description: 'Soft-deletes one cell; it is kept but no longer shown on the grid.',
					permission: ['schedule:delete'],
					params: scheduleIdSchema,
					response: removedSchema,
					errors: { 404: 'The cell does not exist or its employee is not visible to the caller (`hr.notFound.schedule`)' },
				}),
			});
	}
}
