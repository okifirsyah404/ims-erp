/**
 * Injection tokens of the task module (ADR-0035).
 */
import type { InjectionToken } from 'tsyringe';
import type { ITaskRepository } from '../contracts/task.repository.interface';
import type { ExportedTaskService } from '../services/exported-task.service';
import type { TaskService } from '../services/task.service';

export const TASK_REPOSITORY_TOKEN: InjectionToken<ITaskRepository> = Symbol('TASK_REPOSITORY');
export const TASK_SERVICE_TOKEN: InjectionToken<TaskService> = Symbol('TASK_SERVICE');
/** Repository-only facade for the project, finance and HR modules. */
export const EXPORTED_TASK_SERVICE_TOKEN: InjectionToken<ExportedTaskService> = Symbol('EXPORTED_TASK_SERVICE');
