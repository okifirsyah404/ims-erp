import type { ErpContext } from '@authorization/elysia-auth';
import { type IPermissionResolver, PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { TASK_SERVICE_TOKEN } from '../constants/di';
import {
	taskAssignSchema,
	taskCreateSchema,
	taskIdParamSchema,
	taskListQuerySchema,
	taskStatusSchema,
	taskUpdateSchema,
} from '../contracts/task.contract';
import { taskRemovedSchema, taskViewSchema } from '../contracts/task-response.contract';
import type { TTaskView } from '../services/task.service';
import { taskContextFor } from '../utils/task-context';

/** `/docs` must match what the task service returns. */
export type TTaskDocs = [AssertDoc<DocFits<TTaskView, typeof taskViewSchema>>];

const NOT_VISIBLE =
	'The task does not exist, or it is a task of a project the caller does not see (`task.notFound`)';
const PROJECT_RULES =
	'A project task needs a project the caller sees (`task.projectNotFound`) that is active (`task.projectNotActive`)';
const ASSIGNEE =
	'the assignee is not found, not active, or has no login for a project task (`task.assignee.notFound`, `task.assignee.inactive`, `task.assignee.noLogin`)';

/**
 * Every task of the ERP (`/tasks`, ADR-0035): employee tasks outside projects
 * and project checklist tasks.
 *
 * @remarks
 * Reading needs `task:read`, giving `task:create`, editing, status and delete
 * `task:update`, assigning `task:assign`. A project task is edited or deleted
 * only with `task:assign` too, and its status moved by its assignee or a
 * `task:assign` holder. Every employee task is visible; a project task only
 * with its project (whoever sees every project, its PIC, or an employee with
 * a live task in it).
 */
export class TaskController {
	static plugin() {
		const service = container.resolve(TASK_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const context = (erp: ErpContext) => taskContextFor(permissions, erp);
		const id = (params: unknown) => taskIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'tasks', prefix: '/tasks', tags: ['Task'], guards: 'erp' })
			.get('', async ({ query, erp }) => okPaginated(await service.list(await context(erp), taskListQuerySchema.parse(query))), {
				erp: { permission: ['task:read'] },
				detail: routeDoc({
					summary: 'List tasks',
					description:
						'Employee tasks and the project tasks of the projects the caller sees, filtered by project, assignee, status, due date and title. The default order puts open tasks and the nearest due date first. Each row carries its assignee and project.',
					permission: ['task:read'],
					query: taskListQuerySchema,
					response: taskViewSchema,
					paginated: true,
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) => status(201, created(await service.createTask(await context(erp), taskCreateSchema.parse(body)))),
				{
					erp: { permission: ['task:create'] },
					detail: routeDoc({
						summary: 'Give a task',
						description:
							'Creates a `todo` task. Without `projectId` it is an employee task: the assignee is required and `stage`/`fieldStartTime` are refused. With `projectId` it joins the end of the project checklist: `stage` is required and must be a stage of the project kind. The assignee is notified unless they are the caller.',
						permission: ['task:create'],
						body: taskCreateSchema,
						response: taskViewSchema,
						status: 201,
						errors: {
							404: PROJECT_RULES,
							422: `The project is not active, the stage is missing or not of the project kind (\`task.stageRequired\`, \`task.stageNotForKind\`), project fields on an employee task (\`task.projectFields\`), the assignee is missing for an employee task (\`task.assignee.required\`) or ${ASSIGNEE}`,
						},
					}),
				},
			)
			.get('/:id', async ({ params, erp }) => ok(await service.get(await context(erp), id(params))), {
				erp: { permission: ['task:read'] },
				detail: routeDoc({
					summary: 'Get a task',
					description: 'One task with its assignee and project.',
					permission: ['task:read'],
					params: taskIdParamSchema,
					response: taskViewSchema,
					errors: { 404: NOT_VISIBLE },
				}),
			})
			.put('/:id', async ({ params, body, erp }) => ok(await service.updateTask(await context(erp), id(params), taskUpdateSchema.parse(body))), {
				erp: { permission: ['task:update'] },
				detail: routeDoc({
					summary: 'Edit a task',
					description:
						'Replaces the assignee, title, description, due date and, for a project task, the stage and field start time. The project and the status do not change here. A project task needs `task:assign` and an active project. Only a change of assignee notifies the new assignee.',
					permission: ['task:update'],
					params: taskIdParamSchema,
					body: taskUpdateSchema,
					response: taskViewSchema,
					errors: {
						403: 'A project task and the caller lacks `task:assign` (`task.forbidden.assign`)',
						404: NOT_VISIBLE,
						422: `The project is not active, the stage is not valid, project fields on an employee task, or ${ASSIGNEE}`,
					},
				}),
			})
			.post(
				'/:id/status',
				async ({ params, body, erp }) => ok(await service.setTaskStatus(await context(erp), id(params), taskStatusSchema.parse(body).status)),
				{
					erp: { permission: ['task:update'] },
					detail: routeDoc({
						summary: 'Set the status of a task',
						description:
							'Moves a task to `todo`, `in_progress`, `done` (stamps who and when) or `cancelled` (any other status clears them). A project task is moved by its assignee, or by a caller holding `task:assign`, on an active project.',
						permission: ['task:update'],
						params: taskIdParamSchema,
						body: taskStatusSchema,
						response: taskViewSchema,
						errors: {
							403: 'A project task not assigned to the caller and the caller lacks `task:assign` (`task.forbidden.assign`)',
							404: NOT_VISIBLE,
							422: 'The project is closed or cancelled (`task.projectNotActive`)',
						},
					}),
				},
			)
			.post(
				'/:id/assign',
				async ({ params, body, erp }) =>
					ok(await service.assignTask(await context(erp), id(params), taskAssignSchema.parse(body).assigneeEmployeeId)),
				{
					erp: { permission: ['task:assign'] },
					detail: routeDoc({
						summary: 'Assign a task',
						description:
							'Gives the task to another employee (null leaves a project task unassigned; an employee task always has one). The new assignee is notified unless they are the caller.',
						permission: ['task:assign'],
						params: taskIdParamSchema,
						body: taskAssignSchema,
						response: taskViewSchema,
						errors: {
							404: NOT_VISIBLE,
							422: `The project is not active, the assignee is missing for an employee task (\`task.assignee.required\`) or ${ASSIGNEE}`,
						},
					}),
				},
			)
			.delete('/:id', async ({ params, erp }) => ok(await service.removeTask(await context(erp), id(params))), {
				erp: { permission: ['task:update'] },
				detail: routeDoc({
					summary: 'Delete a task',
					description: 'Soft deletes a task of any status. A project task needs `task:assign` and an active project.',
					permission: ['task:update'],
					params: taskIdParamSchema,
					response: taskRemovedSchema,
					errors: {
						403: 'A project task and the caller lacks `task:assign` (`task.forbidden.assign`)',
						404: NOT_VISIBLE,
						422: 'The project is closed or cancelled (`task.projectNotActive`)',
					},
				}),
			});
	}
}
