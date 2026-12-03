import { z } from 'zod';
import { TASK_STATUSES } from '@drizzle/schemas/human-resource.schema';
import { docDate, docId, docTimestamp, docUserId } from '@http/openapi-fields';
import { leavePersonRefSchema } from './leave-response.contract';

/** `data` of the employee task routes: a task with its employee. */
export const employeeTaskSchema = z
	.object({
		id: docId('Task id'),
		employeeId: docId('Employee the task is given to'),
		title: z.string(),
		description: z.string().nullable(),
		dueDate: docDate().nullable(),
		status: z.enum(TASK_STATUSES).describe('`open`, `done` or `cancelled`; `done` stamps `doneAt`, any other status clears it'),
		doneAt: docTimestamp().nullable(),
		createdBy: docUserId('User who gave the task').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		employee: leavePersonRefSchema.nullable().describe('Null when the employee is no longer visible to the caller'),
	})
	.meta({ id: 'TaskEmployeeTask' })
	.describe('A task given to an employee outside projects');

/** `data` of `DELETE /human-resources/employee-tasks/:id` (and of the salary-period and salary-record deletes). */
export const removedSchema = z.object({ removed: z.literal(true) }).describe('Confirms the soft delete');
