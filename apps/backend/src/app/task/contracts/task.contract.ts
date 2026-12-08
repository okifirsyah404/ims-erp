import { z } from 'zod';
import { PROJECT_STAGES } from '@drizzle/schemas/project.schema';
import { TASK_STATUSES } from '@drizzle/schemas/task.schema';

/**
 * Request schemas of the task module (ADR-0035, BE-7-1). One task model for
 * employee tasks (no project) and project checklist tasks. Business dates are
 * Jakarta `YYYY-MM-DD` strings; the field start time is `HH:MM`.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

const dueDate = z.iso
	.date()
	.nullish()
	.transform((value) => value ?? null)
	.describe('Due date `YYYY-MM-DD` (Asia/Jakarta); null for none');

/** B-45 (KL-9): optional field start time HH:MM (Asia/Jakarta); only with a project. */
const fieldStartTime = z
	.string()
	.regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:MM')
	.nullish()
	.or(z.literal('').transform(() => null))
	.transform((value) => value ?? null)
	.describe('Optional field start time `HH:MM` (Asia/Jakarta), project tasks only; empty string clears it');

const stage = z
	.enum(PROJECT_STAGES)
	.nullish()
	.transform((value) => value ?? null)
	.describe('Project stage the task belongs to; required with a project, refused without one');

const assigneeEmployeeId = z
	.uuid()
	.nullish()
	.transform((value) => value ?? null)
	.describe('Employee who does the task: an active employee, with a login for a project task');

/** `true`/`false` query flag. */
const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

export const TASK_DUE_FILTERS = ['overdue', 'today', 'upcoming', 'none'] as const;
export type TaskDueFilter = (typeof TASK_DUE_FILTERS)[number];

export const TASK_SORTS = ['title', 'status', 'dueDate', 'createdAt'] as const;

const listFilters = {
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(200).default(20).describe('Rows per page, 1 to 200'),
	projectId: z.uuid().optional().describe('Only the tasks of this project'),
	hasProject: flag.optional().describe('`false`: only employee tasks outside projects; `true`: only project tasks'),
	status: z.enum(TASK_STATUSES).optional().describe('Only tasks in this status'),
	due: z
		.enum(TASK_DUE_FILTERS)
		.optional()
		.describe('`overdue`: due before today and not done or cancelled; `today`; `upcoming`: due after today; `none`: no due date'),
	search: z.string().trim().max(100).optional().describe('Text matched against the title'),
	sort: z.enum(TASK_SORTS).default('createdAt').describe('Sort column; the default puts open tasks and the nearest due date first'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
};

export const taskListQuerySchema = z.object({
	...listFilters,
	assigneeEmployeeId: z.uuid().optional().describe('Only the tasks of this employee'),
});

/** `GET /tasks/me`: always the caller's own tasks. */
export const myTaskListQuerySchema = z.object(listFilters);

export const taskIdParamSchema = z.object({ id: z.uuid().describe('Task id') });

/** `POST /tasks`: an employee task (no project) or a project task. */
export const taskCreateSchema = z.object({
	projectId: z
		.uuid()
		.nullish()
		.transform((value) => value ?? null)
		.describe('Project of the task; null for an employee task outside projects'),
	assigneeEmployeeId,
	title: z.string().trim().min(1).max(200).describe('What has to be done'),
	description: optionalText(2000).describe('Details'),
	dueDate,
	stage,
	fieldStartTime,
});

/** `PUT /tasks/:id`: replaces the editable fields; the project never changes and the status has its own route. */
export const taskUpdateSchema = taskCreateSchema.omit({ projectId: true });

/** `POST /tasks/me`: the project person in charge adds a task to their project. */
export const myTaskCreateSchema = taskCreateSchema.extend({
	projectId: z.uuid().describe('Project the caller leads'),
});

export const taskStatusSchema = z.object({
	status: z.enum(TASK_STATUSES).describe('`todo`, `in_progress`, `done` or `cancelled`; `done` stamps who and when, any other status clears it'),
});

export const taskAssignSchema = z.object({ assigneeEmployeeId });

export type TTaskListQuery = z.output<typeof taskListQuerySchema>;
export type TMyTaskListQuery = z.output<typeof myTaskListQuerySchema>;
export type TTaskCreateBody = z.output<typeof taskCreateSchema>;
export type TTaskUpdateBody = z.output<typeof taskUpdateSchema>;
export type TMyTaskCreateBody = z.output<typeof myTaskCreateSchema>;

/** Server-derived caller of the admin `/tasks` routes (see `utils/task-context.ts`). */
export type TTaskContext = {
	organizationId: string;
	actorUserId: string;
	/** Managers, finance, auditors and ticket managers see the tasks of every project. */
	canViewAllProjects: boolean;
	/** `task:assign`: may change any task (others only their own project task status). */
	canAssign: boolean;
};

/** Caller of the employee portal `/tasks/me` routes. */
export type TMyTaskActor = {
	organizationId: string;
	userId: string;
	employeeId: string;
};
