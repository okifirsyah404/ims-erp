import type { ProjectStage } from '@drizzle/schemas/project.schema';
import type { TaskStatus, TTaskInsert, TTaskSelect } from '@drizzle/schemas/task.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import type { TaskDueFilter, TTaskListQuery } from './task.contract';

/** What a task list may see and which filters apply. */
export type TTaskPaginationRequest = Omit<TTaskListQuery, 'due'> & {
	due?: TaskDueFilter;
	/** Jakarta business date the `due` filter compares with. */
	today: string;
	/**
	 * Project tasks outside these projects are hidden (employee tasks stay
	 * visible); `null` sees every project.
	 */
	visibleProjectIds: string[] | null;
};

/** One stage task of a new project's default checklist. */
export type TStageTaskRow = { title: string; stage: ProjectStage };

/** A live open task due on a date, for the morning reminder. */
export type TTaskDueRow = {
	id: string;
	title: string;
	dueDate: string;
	projectId: string | null;
	assigneeEmployeeId: string;
};

/** Persistence port of `task.tasks`. */
export interface ITaskRepository {
	paginate(request: TTaskPaginationRequest): Promise<TPaginationResult<TTaskSelect>>;
	findById(id: string): Promise<TTaskSelect | null>;
	/** Inserts a task; a project task goes to the end of its project's checklist. */
	create(data: Omit<TTaskInsert, 'id' | 'position' | 'createdAt' | 'updatedAt'>): Promise<TTaskSelect>;
	update(id: string, data: Partial<Pick<TTaskInsert, 'assigneeEmployeeId' | 'title' | 'description' | 'dueDate' | 'stage' | 'fieldStartTime'>>): Promise<TTaskSelect | null>;
	/** `done` stamps `done_by`/`done_at`; any other status clears them. */
	setStatus(id: string, status: TaskStatus, actorUserId: string): Promise<TTaskSelect | null>;
	softDelete(id: string, actorUserId: string): Promise<TTaskSelect | null>;

	// Facade reads (ExportedTaskService) -----------------------------------------

	/** Inserts the default checklist of a new project, positions 0..n-1. */
	insertStageTasks(projectId: string, rows: TStageTaskRow[], tx?: TTx, createdBy?: string | null): Promise<number>;
	/** Live tasks of a project in checklist order. */
	listByProject(projectId: string): Promise<TTaskSelect[]>;
	/** Done and total live, not cancelled tasks per project. */
	progressOf(projectIds: string[]): Promise<{ projectId: string; done: number; total: number }[]>;
	/** A live `todo`/`in_progress` project task of the employee (in `projectId` when given). */
	hasActiveTask(employeeId: string, projectId?: string | null): Promise<boolean>;
	/** A live task (any status) of the employee in the project. */
	hasTaskInProject(employeeId: string, projectId: string): Promise<boolean>;
	/** Tasks each employee had done between two Jakarta dates, split by employee vs project tasks. */
	doneCount(employeeIds: string[], from: string, to: string): Promise<{ employeeId: string; employeeTasks: number; projectTasks: number }[]>;
	/** Projects where the employee holds a live `todo`/`in_progress` task. */
	activeTaskProjectIds(employeeId: string): Promise<string[]>;
	/** Projects where the employee holds a live task of any status. */
	taskProjectIds(employeeId: string): Promise<string[]>;
	/** The earliest field start time of the employee's live tasks in the project due on `date`. */
	fieldStartTime(employeeId: string, projectId: string, date: string): Promise<string | null>;
	/** A task of the project that was started, done, assigned or dated (more than an untouched default). */
	hasWorkedTask(projectId: string, tx?: TTx): Promise<boolean>;
	/** Live assigned `todo`/`in_progress` tasks due on the date. */
	openDueOn(dueDate: string): Promise<TTaskDueRow[]>;
}
