import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** ADR-0035 (BE-7-1): every task, at `/tasks` and `/tasks/me`. */
export const task: TOpenApiModule = {
	name: 'task',
	load: async () => {
		const { MyTaskController } = await import('../../../src/app/task/controllers/my-task.controller');
		const { TaskController } = await import('../../../src/app/task/controllers/task.controller');
		return [MyTaskController.plugin(), TaskController.plugin()] as Elysia[];
	},
};
