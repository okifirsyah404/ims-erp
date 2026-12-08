import { z } from 'zod';
import { PROJECT_STAGES } from '@drizzle/schemas/project.schema';
import { TASK_STATUSES } from '@drizzle/schemas/task.schema';
import { docDate, docId, docTimestamp, docUserId } from '@http/openapi-fields';

/** `data` of every task route: a task with its assignee and project. */
export const taskViewSchema = z
	.object({
		id: docId('Task id'),
		projectId: docId('Project of the task; null for an employee task outside projects').nullable(),
		assigneeEmployeeId: docId('Employee who does the task').nullable(),
		title: z.string(),
		description: z.string().nullable(),
		dueDate: docDate('Due date').nullable(),
		stage: z.enum(PROJECT_STAGES).nullable().describe('Project stage; null for an employee task'),
		position: z.number().int().nullable().describe('Order inside the project checklist; null for an employee task'),
		fieldStartTime: z.string().nullable().describe('Optional field start time `HH:MM` (Asia/Jakarta) of a project task'),
		status: z.enum(TASK_STATUSES).describe('`todo`, `in_progress`, `done` or `cancelled`'),
		doneBy: docUserId('User who marked it done').nullable(),
		doneAt: docTimestamp().nullable(),
		createdBy: docUserId('User who gave the task').nullable(),
		deletedBy: docUserId('User who removed it').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the task is removed (soft)').nullable(),
		assignee: z
			.object({ id: docId('Employee id'), code: z.string().describe('Employee code'), name: z.string() })
			.nullable()
			.describe('The assignee employee, null when unassigned'),
		project: z
			.object({ id: docId('Project id'), code: z.string().describe('Project number') })
			.nullable()
			.describe('The project of a project task'),
	})
	.meta({ id: 'TaskView' })
	.describe('A task of an employee or of a project');

/** `data` of the task deletes. */
export const taskRemovedSchema = z.object({ removed: z.literal(true) }).describe('Confirms the soft delete');
