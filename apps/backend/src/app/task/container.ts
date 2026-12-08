import type { DependencyContainer } from 'tsyringe';
import { EXPORTED_TASK_SERVICE_TOKEN, TASK_REPOSITORY_TOKEN, TASK_SERVICE_TOKEN } from './constants/di';
import { TaskRepository } from './repositories/task.repository';
import { ExportedTaskService } from './services/exported-task.service';
import { TaskService } from './services/task.service';

/**
 * Registers the task module (ADR-0035).
 *
 * @remarks
 * Nothing resolves at registration time: `TaskService` reads the project and
 * HR modules through their repository-only facades, and the project, finance
 * and HR modules read tasks through `ExportedTaskService` (repository-only),
 * so the order against `registerProject` / `registerHumanResource` does not
 * matter as long as every module registers before the first resolve.
 */
export function registerTask(container: DependencyContainer): void {
	container.register(TASK_REPOSITORY_TOKEN, { useClass: TaskRepository });
	container.register(EXPORTED_TASK_SERVICE_TOKEN, { useClass: ExportedTaskService });
	container.register(TASK_SERVICE_TOKEN, { useClass: TaskService });
}
