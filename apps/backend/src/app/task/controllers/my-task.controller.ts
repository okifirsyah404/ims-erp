import type { EmployeePortalContext } from '@authorization/employee-portal-guard';
import { routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { TASK_SERVICE_TOKEN } from '../constants/di';
import {
	myTaskCreateSchema,
	myTaskListQuerySchema,
	type TMyTaskActor,
	taskIdParamSchema,
	taskStatusSchema,
	taskUpdateSchema,
} from '../contracts/task.contract';
import { taskRemovedSchema, taskViewSchema } from '../contracts/task-response.contract';

/** Who may call a portal route at all (the `employee-portal` guard). */
const WHO =
	'Any employee with a live employee record in the active organization may call it (a user holding the `admin`, `investor` or `customer` app role is refused with 403).';
const PIC_ONLY =
	'Only the person in charge of the task\'s project may do it (`task.forbidden.pic`); the project must be active (`task.projectNotActive`).';
const NOT_MINE = 'The task does not exist, or is neither the caller\'s nor a task of a project they lead (`task.notFound`)';

/**
 * Employee portal task routes (`/tasks/me`, ADR-0035): the caller's own
 * tasks, and the tasks of the projects they lead (PIC).
 *
 * @remarks
 * Mounted behind the `employee-portal` guard and before the admin
 * `/tasks/:id` routes; the actor comes from `ctx.erp.employee` and the
 * session, so no route carries an `employeeId`.
 */
export class MyTaskController {
	static plugin() {
		const service = container.resolve(TASK_SERVICE_TOKEN);
		const actorOf = (erp: EmployeePortalContext): TMyTaskActor => ({
			employeeId: erp.employee.id,
			userId: erp.session.user.id,
			organizationId: erp.organizationId,
		});
		const id = (params: unknown) => taskIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'tasks-employee-portal', prefix: '/tasks/me', tags: ['Task'], guards: 'employee-portal' })
			.get('', async ({ query, erp }) => okPaginated(await service.myList(actorOf(erp), myTaskListQuerySchema.parse(query))), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'List my tasks',
					description: `The tasks assigned to the caller, employee and project tasks together (\`hasProject\` separates them), open first. ${WHO}`,
					query: myTaskListQuerySchema,
					response: taskViewSchema,
					paginated: true,
				}),
			})
			.post('', async ({ body, erp, status }) => status(201, created(await service.myCreate(actorOf(erp), myTaskCreateSchema.parse(body)))), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'Add a task to my project (PIC only)',
					description: `Adds a task to the end of the checklist of an active project the caller leads; the assignee (an active employee with a login) is notified unless it is the caller. ${WHO} ${PIC_ONLY}`,
					body: myTaskCreateSchema,
					response: taskViewSchema,
					status: 201,
					errors: {
						403: 'The caller is not the project person in charge (`task.forbidden.pic`)',
						404: 'The project does not exist or the caller is neither its PIC nor holds a live task in it (`task.projectNotFound`)',
						422: 'The project is not active, the stage is missing or not of the project kind, or the assignee cannot take the task',
					},
				}),
			})
			.put('/:id', async ({ params, body, erp }) => ok(await service.myUpdate(actorOf(erp), id(params), taskUpdateSchema.parse(body))), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'Update a task of my project (PIC only)',
					description: `Replaces the assignee, title, description, due date, stage and field start time of a project task. ${WHO} ${PIC_ONLY}`,
					params: taskIdParamSchema,
					body: taskUpdateSchema,
					response: taskViewSchema,
					errors: {
						403: 'The caller is not the project person in charge (`task.forbidden.pic`)',
						404: NOT_MINE,
						422: 'The project is not active, the stage is not valid, or the assignee cannot take the task',
					},
				}),
			})
			.post(
				'/:id/status',
				async ({ params, body, erp }) => ok(await service.mySetStatus(actorOf(erp), id(params), taskStatusSchema.parse(body).status)),
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'Set the status of my task',
						description: `Moves one of the caller's own tasks, or any task of a project they lead, to \`todo\`, \`in_progress\`, \`done\` (stamps who and when) or \`cancelled\`. Someone else's task answers 404. A project task needs an active project. ${WHO}`,
						params: taskIdParamSchema,
						body: taskStatusSchema,
						response: taskViewSchema,
						errors: { 404: NOT_MINE, 422: 'The project is closed or cancelled (`task.projectNotActive`)' },
					}),
				},
			)
			.delete('/:id', async ({ params, erp }) => ok(await service.myRemove(actorOf(erp), id(params))), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'Remove a task of my project (PIC only)',
					description: `Soft deletes a project task. ${WHO} ${PIC_ONLY}`,
					params: taskIdParamSchema,
					response: taskRemovedSchema,
					errors: {
						403: 'The caller is not the project person in charge (`task.forbidden.pic`)',
						404: NOT_MINE,
						422: 'The project is closed or cancelled (`task.projectNotActive`)',
					},
				}),
			});
	}
}
