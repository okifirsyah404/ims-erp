import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { TASK_SERVICE_TOKEN } from '../constants/di';
import { recordIdParamSchema, taskBodySchema, taskListQuerySchema, taskStatusSchema } from '../contracts/hr-records.contract';
import { employeeTaskSchema, removedSchema } from '../contracts/task-response.contract';
import type { TTaskView } from '../services/task.service';
import { hrContext } from './hr-context';

/** `/docs` must match what the task service returns. */
export type TTaskDocs = [AssertDoc<DocFits<TTaskView, typeof employeeTaskSchema>>];

const NOT_VISIBLE = 'The task does not exist or its employee is not visible to the caller (`hr.notFound.task`)';

/**
 * Tasks given to employees outside projects (`/hr/tasks`, M08). Reading
 * needs `task:read`; giving `task:create`; editing and ticking off
 * `task:update`. Only employees the caller sees (ERP-0034 scope).
 */
export class TaskController {
	static plugin() {
		const service = container.resolve(TASK_SERVICE_TOKEN);
		const context = hrContext();
		const id = (params: unknown) => recordIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'hr-tasks', prefix: '/human-resources/employee-tasks', tags: ['Human Resource'], guards: 'erp' })
			.get('', async ({ query, erp }) => okPaginated(await service.list((await context(erp)).scope, taskListQuerySchema.parse(query))), {
				erp: { permission: ['task:read'] },
				detail: routeDoc({
					summary: 'List employee tasks',
					description: 'Tasks given to the employees the caller sees, filtered by employee and status, open first. Each row carries its employee.',
					permission: ['task:read'],
					query: taskListQuerySchema,
					response: employeeTaskSchema,
					paginated: true,
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) => {
					const ctx = await context(erp);
					return status(201, created(await service.create(ctx.scope, ctx.actorUserId, taskBodySchema.parse(body))));
				},
				{
					erp: { permission: ['task:create'] },
					detail: routeDoc({
						summary: 'Give an employee a task',
						description: 'Creates an `open` task for an active employee and notifies the employee in-app when they have a login.',
						permission: ['task:create'],
						body: taskBodySchema,
						response: employeeTaskSchema,
						status: 201,
						errors: {
							404: 'The employee does not exist or is not visible to the caller (`hr.notFound.employee`)',
							422: 'The employee is not active (`hr.employeeState.inactive`)',
						},
					}),
				},
			)
			.put('/:id', async ({ params, body, erp }) => ok(await service.update((await context(erp)).scope, id(params), taskBodySchema.parse(body))), {
				erp: { permission: ['task:update'] },
				detail: routeDoc({
					summary: 'Edit a task',
					description: 'Replaces the employee, title, description and due date of a task; the status is changed with the status route. Moving it to another employee needs that employee to be active.',
					permission: ['task:update'],
					params: recordIdParamSchema,
					body: taskBodySchema,
					response: employeeTaskSchema,
					errors: {
						404: `${NOT_VISIBLE}, or the new employee is not visible (\`hr.notFound.employee\`)`,
						422: 'The new employee is not active (`hr.employeeState.inactive`)',
					},
				}),
			})
			.post(
				'/:id/status',
				async ({ params, body, erp }) => ok(await service.setStatus((await context(erp)).scope, id(params), taskStatusSchema.parse(body).status)),
				{
					erp: { permission: ['task:update'] },
					detail: routeDoc({
						summary: 'Set the status of a task',
						description: 'Marks a task `done` (stamps `doneAt`), `cancelled` or `open` again (clears `doneAt`). Any status can move to any other.',
						permission: ['task:update'],
						params: recordIdParamSchema,
						body: taskStatusSchema,
						response: employeeTaskSchema,
						errors: { 404: NOT_VISIBLE },
					}),
				},
			)
			.delete('/:id', async ({ params, erp }) => ok(await service.remove((await context(erp)).scope, id(params))), {
				erp: { permission: ['task:update'] },
				detail: routeDoc({
					summary: 'Delete a task',
					description: 'Soft deletes a task of any status; it disappears from the list.',
					permission: ['task:update'],
					params: recordIdParamSchema,
					response: removedSchema,
					errors: { 404: NOT_VISIBLE },
				}),
			});
	}
}
