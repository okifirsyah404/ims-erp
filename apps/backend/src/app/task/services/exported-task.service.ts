import type { ProjectKind } from '@drizzle/schemas/project.schema';
import type { TTaskSelect } from '@drizzle/schemas/task.schema';
import type { TTx } from '@drizzle/types';
import { inject, injectable } from 'tsyringe';
import { TASK_REPOSITORY_TOKEN } from '../constants/di';
import type { ITaskRepository } from '../contracts/task.repository.interface';
import { DEFAULT_STAGE_TASKS } from '../utils/stage-tasks';

/**
 * Cross-module facade of the task module (ADR-0035, BE-7-1).
 *
 * @remarks
 * Depends only on the task repository, so the project module (stage seeding,
 * detail, visibility, order-cancel checks), finance (advances, travel) and HR
 * (work reports, employee portal) can read tasks while `TaskService` validates
 * projects and employees through their modules, without a DI cycle
 * (elysia-module rule 3.5). No caller visibility: callers authorize their own
 * routes. The facade knows tasks only; whether a project is active is the
 * caller's check through the project module.
 */
@injectable()
export class ExportedTaskService {
	constructor(@inject(TASK_REPOSITORY_TOKEN) private readonly repository: ITaskRepository) {}

	/** The default checklist of a new project of `kind`, inside the caller's transaction (`createdBy` = who created the project). */
	seedStageTasks(projectId: string, kind: ProjectKind, tx?: TTx, createdBy: string | null = null): Promise<number> {
		return this.repository.insertStageTasks(projectId, DEFAULT_STAGE_TASKS[kind], tx, createdBy);
	}

	/** Live tasks of a project in checklist order. */
	listByProject(projectId: string): Promise<TTaskSelect[]> {
		return this.repository.listByProject(projectId);
	}

	/** One live task, or `null` (evidence and work reports check a `task_id` with it). */
	findTask(id: string): Promise<TTaskSelect | null> {
		return this.repository.findById(id);
	}

	/** Done and total live, not cancelled tasks per project (projects without tasks are absent). */
	async progressOf(projectIds: string[]): Promise<Map<string, { done: number; total: number }>> {
		const rows = await this.repository.progressOf([...new Set(projectIds)]);
		return new Map(rows.map((row) => [row.projectId, { done: row.done, total: row.total }]));
	}

	/** M09-7 (KL-10): a live `todo`/`in_progress` project task of the employee (in `projectId` when given). */
	hasActiveTask(employeeId: string, projectId?: string | null): Promise<boolean> {
		return this.repository.hasActiveTask(employeeId, projectId);
	}

	/** M09-19 (BP-1): a live task (any status) of the employee in the project. */
	hasTaskInProject(employeeId: string, projectId: string): Promise<boolean> {
		return this.repository.hasTaskInProject(employeeId, projectId);
	}

	/** B-44 (LK-4): tasks each employee had done between two Jakarta dates (employee vs project tasks). */
	doneCount(employeeIds: string[], from: string, to: string): Promise<{ employeeId: string; employeeTasks: number; projectTasks: number }[]> {
		return this.repository.doneCount([...new Set(employeeIds)], from, to);
	}

	/** PK-10: projects where the employee holds a live open task (the caller keeps the active ones). */
	activeTaskProjects(employeeId: string): Promise<string[]> {
		return this.repository.activeTaskProjectIds(employeeId);
	}

	/** Projects where the employee holds a live task of any status (project visibility). */
	taskProjectIds(employeeId: string): Promise<string[]> {
		return this.repository.taskProjectIds(employeeId);
	}

	/** B-45 (KL-9): the field start time of the employee's task on the project that day, or `null`. */
	fieldStartTime(employeeId: string, projectId: string, date: string): Promise<string | null> {
		return this.repository.fieldStartTime(employeeId, projectId, date);
	}

	/** Order cancel: a task of the project was started, done, assigned or dated. */
	hasWorkedTask(projectId: string, tx?: TTx): Promise<boolean> {
		return this.repository.hasWorkedTask(projectId, tx);
	}
}
