/**
 * Public entry point of the task module (ADR-0035, BE-7-1): every task of the
 * ERP, employee tasks and project checklist tasks, at `/tasks` (admin) and
 * `/tasks/me` (employee portal).
 */
import Elysia from 'elysia';
import { MyTaskController } from './controllers/my-task.controller';
import { TaskController } from './controllers/task.controller';

export { registerTask } from './container';
export { registerTaskDueSchedule } from './queues/task-due.queue';
export { startTaskDueWorker } from './queues/task-due.worker';
export { EXPORTED_TASK_SERVICE_TOKEN, TASK_SERVICE_TOKEN } from './constants/di';
export type { ExportedTaskService } from './services/exported-task.service';
export type { TaskService } from './services/task.service';

/** Elysia instance mounting the task module's controllers, in route order. */
export function taskModule() {
	return (
		new Elysia({ name: 'task' })
			// Employee portal: /tasks/me/*, before the admin /tasks/:id routes.
			.use(MyTaskController.plugin())
			.use(TaskController.plugin())
	);
}
