/**
 * Task module schema — owns the `task` Postgres schema (ADR-0035, DB-6-1).
 *
 * @remarks
 * One table for every task of the ERP: an employee task outside projects
 * (`project_id` null, was `human_resource.employee_tasks`) and the checklist
 * task of a project (`project_id` set, with `stage`, `position` and
 * `field_start_time`, was `project.tasks`). Ids were kept by the data copy,
 * so `project.evidence.task_id` and `human_resource.work_reports.task_id`
 * still point at the same rows.
 *
 * Company-wide: no `organization_id` (single organization, ADR-0031). The
 * project and the assignee employee are nullable logical references
 * (ADR-0014) checked through the project and human resource contracts.
 * `task_dependencies` is target-only (defined in `docs.dbml`, ADR-0024 Q22).
 */
import {
	unixTimestamp,
	unixTimestampNullable,
} from '@drizzle/datatypes/unix-timestamp';
import { sql } from 'drizzle-orm';
import {
	check,
	date,
	index,
	integer,
	pgSchema,
	text,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core';
import type { ProjectStage } from './project.schema';

export const taskSchema = pgSchema('task');

/* ------------------------------------------------------------------------ *
 * Vocabularies
 * ------------------------------------------------------------------------ */

/** ADR-0035 (Q4): one status vocabulary for employee and project tasks. */
export const TASK_STATUSES = ['todo', 'in_progress', 'done', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Statuses that still need work (reminders, active-task checks). */
export const OPEN_TASK_STATUSES = ['todo', 'in_progress'] as const satisfies readonly TaskStatus[];

const timestamps = {
	createdAt: unixTimestamp('created_at').notNull(),
	updatedAt: unixTimestamp('updated_at')
		.notNull()
		.$onUpdate(() => new Date()),
	deletedAt: unixTimestampNullable('deleted_at'),
};

/* ------------------------------------------------------------------------ *
 * task.tasks
 * ------------------------------------------------------------------------ */

export const tasks = taskSchema.table(
	'tasks',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		/** Logical reference to project.projects.id — cross-module FK omitted. Null = employee task. */
		projectId: uuid('project_id'),
		/** Logical reference to human_resource.employees.id — cross-module FK omitted. */
		assigneeEmployeeId: uuid('assignee_employee_id'),
		title: varchar('title', { length: 200 }).notNull(),
		description: text('description'),
		dueDate: date('due_date'),
		/** Project stage; only with a project. */
		stage: text('stage').$type<ProjectStage>(),
		/** Checklist order; only with a project. */
		position: integer('position'),
		/** B-45 (KL-9): optional field start time HH:MM (Asia/Jakarta); only with a project. */
		fieldStartTime: varchar('field_start_time', { length: 5 }),
		status: text('status').$type<TaskStatus>().notNull().default('todo'),
		/** Logical reference to auth.users.id — who marked the task done. */
		doneBy: text('done_by'),
		doneAt: unixTimestampNullable('done_at'),
		/** Logical reference to auth.users.id. */
		createdBy: text('created_by'),
		/** Logical reference to auth.users.id. */
		deletedBy: text('deleted_by'),
		...timestamps,
	},
	(table) => [
		index('tasks_project_position_idx').on(table.projectId, table.position),
		index('tasks_assignee_employee_id_idx').on(table.assigneeEmployeeId),
		// The task-due reminder scan and the due filter.
		index('tasks_status_due_date_idx').on(table.status, table.dueDate),
		// BE-1-1: default list sort.
		index('tasks_created_at_idx').on(table.createdAt),
		check(
			'tasks_status_check',
			sql`${table.status} IN ('todo', 'in_progress', 'done', 'cancelled')`,
		),
		check(
			'tasks_stage_check',
			sql`${table.stage} IS NULL OR ${table.stage} IN ('preparation', 'delivery', 'installation', 'testing', 'training', 'handover', 'warranty')`,
		),
		check(
			'tasks_project_columns_check',
			sql`${table.projectId} IS NOT NULL OR (${table.stage} IS NULL AND ${table.position} IS NULL AND ${table.fieldStartTime} IS NULL)`,
		),
	],
);

export type TTaskSelect = typeof tasks.$inferSelect;
export type TTaskInsert = typeof tasks.$inferInsert;
