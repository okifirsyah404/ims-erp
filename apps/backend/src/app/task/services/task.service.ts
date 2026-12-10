import { EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN } from '@app/human-resource/constants/di';
import type { ExportedEmployeeService } from '@app/human-resource/services/exported-employee.service';
import { EXPORTED_NOTIFICATION_SERVICE_TOKEN } from '@app/notification/constants/di';
import type { ExportedNotificationService } from '@app/notification/services/exported-notification.service';
import { EXPORTED_PROJECT_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ExportedProjectService, TTaskProject } from '@app/project/services/exported-project.service';
import type { ProjectStage } from '@drizzle/schemas/project.schema';
import type { TaskStatus, TTaskSelect } from '@drizzle/schemas/task.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { businessDateOf } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import { TASK_REPOSITORY_TOKEN } from '../constants/di';
import type {
	TMyTaskActor,
	TMyTaskCreateBody,
	TMyTaskListQuery,
	TTaskContext,
	TTaskCreateBody,
	TTaskListQuery,
	TTaskUpdateBody,
} from '../contracts/task.contract';
import type { ITaskRepository } from '../contracts/task.repository.interface';
import {
	TaskAssigneeError,
	TaskForbiddenError,
	TaskNotFoundError,
	TaskProjectFieldsError,
	TaskProjectNotActiveError,
	TaskProjectNotFoundError,
	TaskStageNotForKindError,
	TaskStageRequiredError,
} from '../errors/task.errors';

/** The employee a task is assigned to. */
export type TTaskAssignee = { id: string; code: string; name: string };
/** The project of a project task. */
export type TTaskProjectRef = { id: string; code: string };
/** A task as every task route returns it. */
export type TTaskView = TTaskSelect & { assignee: TTaskAssignee | null; project: TTaskProjectRef | null };

/** Who is acting and what they may do, for the shared rules of the admin and portal routes. */
type TActor = {
	userId: string;
	organizationId: string;
	/** Lazily resolved employee of the caller (null without one). */
	employeeId: () => Promise<string | null>;
	canViewAllProjects: boolean;
	canAssign: boolean;
};

/**
 * Every task of the ERP (ADR-0035, BE-7-1): employee tasks outside projects
 * and project checklist tasks, one model and one status vocabulary.
 *
 * @remarks
 * Rules moved from the HR and project modules, not changed:
 * - a project task needs a visible, active project (project module contract:
 *   `ExportedProjectService.taskProject`); visible = the caller sees every
 *   project, leads it, or holds a live task in it; `stage` must be one of the
 *   project kind's stages; `stage`/`field_start_time` only with a project;
 * - the assignee is an active employee (HR contract), with a login for a
 *   project task (B-45);
 * - editing, assigning and deleting a project task needs `task:assign`; a
 *   status move needs it too unless the caller is the assignee;
 * - `done` stamps `done_by`/`done_at`; the assignee is notified unless they
 *   gave the task themselves.
 */
@injectable()
export class TaskService {
	constructor(
		@inject(TASK_REPOSITORY_TOKEN) private readonly repository: ITaskRepository,
		@inject(EXPORTED_PROJECT_SERVICE_TOKEN)
		private readonly projects: Pick<ExportedProjectService, 'taskProject' | 'projectIdsLedBy' | 'badges'>,
		@inject(EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN)
		private readonly employees: Pick<ExportedEmployeeService, 'findEmployeeById' | 'findEmployeeByUserId' | 'names'>,
		/** The only cross-module notification entry point; failures never block the write. */
		@inject(EXPORTED_NOTIFICATION_SERVICE_TOKEN)
		private readonly notifications?: Pick<ExportedNotificationService, 'notify'>,
	) {}

	// Context ------------------------------------------------------------------

	private adminActor(ctx: TTaskContext): TActor {
		let employee: Promise<string | null> | null = null;
		return {
			userId: ctx.actorUserId,
			organizationId: ctx.organizationId,
			employeeId: () => {
				employee ??= this.employees.findEmployeeByUserId(ctx.actorUserId).then((row) => row?.id ?? null);
				return employee;
			},
			canViewAllProjects: ctx.canViewAllProjects,
			canAssign: ctx.canAssign,
		};
	}

	/** The portal never sees every project; a PIC manages the tasks of their own project only. */
	private portalActor(actor: TMyTaskActor): TActor {
		return {
			userId: actor.userId,
			organizationId: actor.organizationId,
			employeeId: () => Promise.resolve(actor.employeeId),
			canViewAllProjects: false,
			canAssign: false,
		};
	}

	// Views --------------------------------------------------------------------

	private async views(rows: TTaskSelect[]): Promise<TTaskView[]> {
		const [names, badges] = await Promise.all([
			this.employees.names(rows.flatMap((row) => (row.assigneeEmployeeId ? [row.assigneeEmployeeId] : []))),
			this.projects.badges(rows.map((row) => row.projectId)),
		]);
		return rows.map((row) => {
			const name = row.assigneeEmployeeId ? names.get(row.assigneeEmployeeId) : undefined;
			const badge = row.projectId ? badges.get(row.projectId) : undefined;
			return {
				...row,
				assignee: row.assigneeEmployeeId && name ? { id: row.assigneeEmployeeId, code: name.code, name: name.name } : null,
				project: badge ? { id: badge.id, code: badge.code } : null,
			};
		});
	}

	private async view(row: TTaskSelect): Promise<TTaskView> {
		return (await this.views([row]))[0]!;
	}

	// Rules --------------------------------------------------------------------

	/** The project of a project task, if the actor may see it. */
	private async requireProject(actor: TActor, projectId: string): Promise<TTaskProject> {
		const project = await this.projects.taskProject(projectId);
		if (!project) throw new TaskProjectNotFoundError();
		if (actor.canViewAllProjects || project.picUserId === actor.userId) return project;
		const employeeId = await actor.employeeId();
		if (employeeId && (await this.repository.hasTaskInProject(employeeId, projectId))) return project;
		throw new TaskProjectNotFoundError();
	}

	private async requireActiveProject(actor: TActor, projectId: string): Promise<TTaskProject> {
		const project = await this.requireProject(actor, projectId);
		if (project.status !== 'active') throw new TaskProjectNotActiveError();
		return project;
	}

	/** The task, if the actor sees it: every employee task, a project task with its project. */
	private async requireTask(actor: TActor, id: string): Promise<TTaskSelect> {
		const task = await this.repository.findById(id);
		if (!task) throw new TaskNotFoundError();
		if (task.projectId) {
			try {
				await this.requireProject(actor, task.projectId);
			} catch {
				throw new TaskNotFoundError();
			}
		}
		return task;
	}

	/** Active employee; a project task also needs a login (B-45). Returns the login user id. */
	private async assertAssignee(employeeId: string, forProject: boolean): Promise<string | null> {
		const employee = await this.employees.findEmployeeById(employeeId);
		if (!employee) throw new TaskAssigneeError('notFound');
		if (employee.employmentStatus !== 'active') throw new TaskAssigneeError('inactive');
		if (forProject && !employee.userId) throw new TaskAssigneeError('noLogin');
		return employee.userId;
	}

	private assertStage(project: TTaskProject, stage: ProjectStage | null): ProjectStage {
		if (!stage) throw new TaskStageRequiredError();
		if (!project.stages.includes(stage)) throw new TaskStageNotForKindError(stage);
		return stage;
	}

	/** Tells the assignee about a task given to them, unless they gave it themselves. Enqueue-only. */
	private async notifyAssigned(actorUserId: string, task: TTaskSelect, project: TTaskProject | null, assigneeUserId: string | null) {
		if (!assigneeUserId || assigneeUserId === actorUserId) return;
		await this.notifications?.notify(
			project
				? {
						userIds: [assigneeUserId],
						templateCode: 'project.task_assigned',
						variables: { title: task.title, projectCode: project.code, dueDate: task.dueDate ?? '-' },
						sourceType: 'project_task',
						sourceId: task.id,
					}
				: {
						userIds: [assigneeUserId],
						templateCode: 'hr.task_assigned',
						variables: { title: task.title, dueDate: task.dueDate ?? '-' },
						sourceType: 'employee_task',
						sourceId: task.id,
					},
		);
	}

	private async create(actor: TActor, body: TTaskCreateBody): Promise<TTaskView> {
		let project: TTaskProject | null = null;
		let assigneeUserId: string | null = null;
		if (body.projectId) {
			project = await this.requireActiveProject(actor, body.projectId);
			this.assertStage(project, body.stage);
		} else {
			if (body.stage || body.fieldStartTime) throw new TaskProjectFieldsError();
			if (!body.assigneeEmployeeId) throw new TaskAssigneeError('required');
		}
		if (body.assigneeEmployeeId) assigneeUserId = await this.assertAssignee(body.assigneeEmployeeId, !!project);
		const created = await this.repository.create({
			projectId: body.projectId,
			assigneeEmployeeId: body.assigneeEmployeeId,
			title: body.title,
			description: body.description,
			dueDate: body.dueDate,
			stage: project ? body.stage : null,
			fieldStartTime: project ? body.fieldStartTime : null,
			status: 'todo',
			createdBy: actor.userId,
		});
		await this.notifyAssigned(actor.userId, created, project, assigneeUserId);
		return this.view(created);
	}

	private async update(actor: TActor, id: string, body: TTaskUpdateBody): Promise<TTaskView> {
		const current = await this.requireTask(actor, id);
		let project: TTaskProject | null = null;
		if (current.projectId) {
			project = await this.requireActiveProject(actor, current.projectId);
			if (body.stage !== current.stage) this.assertStage(project, body.stage);
		} else {
			if (body.stage || body.fieldStartTime) throw new TaskProjectFieldsError();
			if (!body.assigneeEmployeeId) throw new TaskAssigneeError('required');
		}
		const reassigned = body.assigneeEmployeeId !== current.assigneeEmployeeId;
		const assigneeUserId = reassigned && body.assigneeEmployeeId ? await this.assertAssignee(body.assigneeEmployeeId, !!project) : null;
		const updated = await this.repository.update(id, {
			assigneeEmployeeId: body.assigneeEmployeeId,
			title: body.title,
			description: body.description,
			dueDate: body.dueDate,
			stage: project ? (body.stage ?? current.stage) : null,
			fieldStartTime: project ? body.fieldStartTime : null,
		});
		if (!updated) throw new TaskNotFoundError();
		// Only a change of assignee notifies the new assignee.
		if (reassigned) await this.notifyAssigned(actor.userId, updated, project, assigneeUserId);
		return this.view(updated);
	}

	private async assign(actor: TActor, id: string, assigneeEmployeeId: string | null): Promise<TTaskView> {
		const current = await this.requireTask(actor, id);
		const project = current.projectId ? await this.requireActiveProject(actor, current.projectId) : null;
		if (!project && !assigneeEmployeeId) throw new TaskAssigneeError('required');
		if (assigneeEmployeeId === current.assigneeEmployeeId) return this.view(current);
		const assigneeUserId = assigneeEmployeeId ? await this.assertAssignee(assigneeEmployeeId, !!project) : null;
		const updated = await this.repository.update(id, { assigneeEmployeeId });
		if (!updated) throw new TaskNotFoundError();
		await this.notifyAssigned(actor.userId, updated, project, assigneeUserId);
		return this.view(updated);
	}

	private async setStatus(actor: TActor, id: string, status: TaskStatus, isManager: boolean): Promise<TTaskView> {
		const current = await this.requireTask(actor, id);
		if (current.projectId) {
			await this.requireActiveProject(actor, current.projectId);
			// Assignees move their own tasks; managers move any task.
			if (!isManager && current.assigneeEmployeeId !== (await actor.employeeId())) throw new TaskForbiddenError('assign');
		}
		const updated = await this.repository.setStatus(id, status, actor.userId);
		if (!updated) throw new TaskNotFoundError();
		return this.view(updated);
	}

	private async remove(actor: TActor, id: string): Promise<{ removed: true }> {
		const current = await this.requireTask(actor, id);
		if (current.projectId) await this.requireActiveProject(actor, current.projectId);
		if (!(await this.repository.softDelete(id, actor.userId))) throw new TaskNotFoundError();
		return { removed: true };
	}

	// Admin `/tasks` -----------------------------------------------------------

	/** Every employee task, plus the project tasks of the projects the caller sees. */
	async list(ctx: TTaskContext, query: TTaskListQuery): Promise<TPaginationResult<TTaskView>> {
		const actor = this.adminActor(ctx);
		let visibleProjectIds: string[] | null = null;
		if (!ctx.canViewAllProjects) {
			const employeeId = await actor.employeeId();
			const [led, worked] = await Promise.all([
				this.projects.projectIdsLedBy(ctx.actorUserId),
				employeeId ? this.repository.taskProjectIds(employeeId) : Promise.resolve([]),
			]);
			visibleProjectIds = [...new Set([...led, ...worked])];
		}
		const result = await this.repository.paginate({ ...query, today: businessDateOf(), visibleProjectIds });
		return { meta: result.meta, data: await this.views(result.data) };
	}

	async get(ctx: TTaskContext, id: string): Promise<TTaskView> {
		return this.view(await this.requireTask(this.adminActor(ctx), id));
	}

	createTask(ctx: TTaskContext, body: TTaskCreateBody): Promise<TTaskView> {
		return this.create(this.adminActor(ctx), body);
	}

	/** An employee task needs `task:update` (route); a project task also `task:assign`. */
	async updateTask(ctx: TTaskContext, id: string, body: TTaskUpdateBody): Promise<TTaskView> {
		await this.requireManagerForProjectTask(ctx, id);
		return this.update(this.adminActor(ctx), id, body);
	}

	assignTask(ctx: TTaskContext, id: string, assigneeEmployeeId: string | null): Promise<TTaskView> {
		return this.assign(this.adminActor(ctx), id, assigneeEmployeeId);
	}

	setTaskStatus(ctx: TTaskContext, id: string, status: TaskStatus): Promise<TTaskView> {
		return this.setStatus(this.adminActor(ctx), id, status, ctx.canAssign);
	}

	async removeTask(ctx: TTaskContext, id: string): Promise<{ removed: true }> {
		await this.requireManagerForProjectTask(ctx, id);
		return this.remove(this.adminActor(ctx), id);
	}

	private async requireManagerForProjectTask(ctx: TTaskContext, id: string): Promise<void> {
		if (ctx.canAssign) return;
		const task = await this.requireTask(this.adminActor(ctx), id);
		if (task.projectId) throw new TaskForbiddenError('assign');
	}

	// Employee portal `/tasks/me` ----------------------------------------------

	/** The caller's own tasks (employee and project tasks). */
	async myList(actor: TMyTaskActor, query: TMyTaskListQuery): Promise<TPaginationResult<TTaskView>> {
		const result = await this.repository.paginate({
			...query,
			assigneeEmployeeId: actor.employeeId,
			today: businessDateOf(),
			visibleProjectIds: null,
		});
		return { meta: result.meta, data: await this.views(result.data) };
	}

	/** The project PIC gate of the portal task writes. */
	private async requirePic(actor: TMyTaskActor, projectId: string): Promise<void> {
		const project = await this.requireActiveProject(this.portalActor(actor), projectId);
		if (project.picUserId !== actor.userId) throw new TaskForbiddenError('pic');
	}

	/** The project task of the portal routes; an employee task of someone else is not found. */
	private async requireMyProjectTask(actor: TMyTaskActor, id: string): Promise<TTaskSelect> {
		const task = await this.requireTask(this.portalActor(actor), id);
		if (!task.projectId) throw new TaskNotFoundError();
		await this.requirePic(actor, task.projectId);
		return task;
	}

	/** The project person in charge adds a task to their project. */
	async myCreate(actor: TMyTaskActor, body: TMyTaskCreateBody): Promise<TTaskView> {
		await this.requirePic(actor, body.projectId);
		return this.create(this.portalActor(actor), body);
	}

	async myUpdate(actor: TMyTaskActor, id: string, body: TTaskUpdateBody): Promise<TTaskView> {
		await this.requireMyProjectTask(actor, id);
		return this.update(this.portalActor(actor), id, body);
	}

	/** Own task (any kind), or any task of a project the caller leads. */
	async mySetStatus(actor: TMyTaskActor, id: string, status: TaskStatus): Promise<TTaskView> {
		const task = await this.repository.findById(id);
		if (!task) throw new TaskNotFoundError();
		const own = task.assigneeEmployeeId === actor.employeeId;
		let pic = false;
		if (task.projectId) {
			const project = await this.projects.taskProject(task.projectId);
			pic = !!project && project.picUserId === actor.userId;
		}
		// Someone else's task answers 404, as if it did not exist.
		if (!own && !pic) throw new TaskNotFoundError();
		const portal = this.portalActor(actor);
		if (task.projectId) await this.requireActiveProject(portal, task.projectId);
		const updated = await this.repository.setStatus(id, status, actor.userId);
		if (!updated) throw new TaskNotFoundError();
		return this.view(updated);
	}

	async myRemove(actor: TMyTaskActor, id: string): Promise<{ removed: true }> {
		await this.requireMyProjectTask(actor, id);
		return this.remove(this.portalActor(actor), id);
	}

	// Reminders ----------------------------------------------------------------

	/**
	 * B-35 / ADR-0035 (Q11): the morning reminder. Every live, open, assigned
	 * task due tomorrow (employee and project tasks) notifies its assignee's
	 * login user; a project task of a project that is no longer active is
	 * skipped. The source id carries the due date, so a moved due date reminds
	 * again.
	 */
	async remindDueTasks(today = businessDateOf()): Promise<{ reminded: number }> {
		const tomorrow = new Date(new Date(`${today}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
		const due = await this.repository.openDueOn(tomorrow);
		const projectIds = [...new Set(due.flatMap((task) => (task.projectId ? [task.projectId] : [])))];
		const projects = new Map<string, TTaskProject | null>();
		for (const projectId of projectIds) projects.set(projectId, await this.projects.taskProject(projectId));
		const users = new Map<string, string | null>();
		let reminded = 0;
		for (const task of due) {
			const project = task.projectId ? projects.get(task.projectId) : null;
			if (task.projectId && project?.status !== 'active') continue;
			if (!users.has(task.assigneeEmployeeId)) {
				const employee = await this.employees.findEmployeeById(task.assigneeEmployeeId);
				users.set(task.assigneeEmployeeId, employee?.employmentStatus === 'active' ? employee.userId : null);
			}
			const userId = users.get(task.assigneeEmployeeId);
			if (!userId) continue;
			await this.notifications?.notify(
				project
					? {
							userIds: [userId],
							templateCode: 'project.task_due',
							variables: { title: task.title, projectCode: project.code, dueDate: task.dueDate },
							sourceType: 'project_task_due',
							sourceId: `${task.id}:${task.dueDate}`,
							metadata: { projectId: project.id },
						}
					: {
							userIds: [userId],
							templateCode: 'task.due',
							variables: { title: task.title, dueDate: task.dueDate },
							sourceType: 'task_due',
							sourceId: `${task.id}:${task.dueDate}`,
						},
			);
			reminded += 1;
		}
		return { reminded };
	}
}
