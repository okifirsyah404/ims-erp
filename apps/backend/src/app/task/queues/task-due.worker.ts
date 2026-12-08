import { Worker } from 'bullmq';
import { appConfig } from '@config/providers/config';
import { container } from 'tsyringe';
import { queueConnection } from '@providers/queue/queue.connection';
import type { QueueWorker } from '@providers/queue/worker-registry';
import { TASK_SERVICE_TOKEN } from '../constants/di';
import { TASK_DUE_QUEUE_NAME } from './task-due.queue';

/**
 * Runs the morning task due reminder (B-35, ADR-0035 Q11): the assignee of
 * every live open task due tomorrow, employee and project tasks, gets an
 * in-app notification. `null` when `scheduler.enabled` is false (tests,
 * scripts). A missed run is not made up.
 */
export function startTaskDueWorker(): QueueWorker | null {
	if (!appConfig.scheduler.enabled) return null;
	const service = container.resolve(TASK_SERVICE_TOKEN);
	const worker = new Worker(TASK_DUE_QUEUE_NAME, async () => service.remindDueTasks(), {
		connection: queueConnection,
		concurrency: 1,
	});
	return {
		onError: (listener) => {
			worker.on('error', listener);
		},
		close: () => worker.close(),
	};
}
