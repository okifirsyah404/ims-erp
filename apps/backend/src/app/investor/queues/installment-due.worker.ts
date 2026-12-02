import { appConfig } from '@config/providers/config';
import { queueConnection } from '@providers/queue/queue.connection';
import type { QueueWorker } from '@providers/queue/worker-registry';
import { Worker } from 'bullmq';
import { container } from 'tsyringe';
import { INVESTOR_NOTIFICATION_SERVICE_TOKEN } from '../constants/di';
import { INSTALLMENT_DUE_QUEUE_NAME } from './installment-due.queue';

/**
 * Runs the daily installment reminder (ERP-0254): installments of active
 * loans due in seven days or today notify the owner and finance in-app.
 * `null` when `scheduler.enabled` is false (tests, scripts).
 */
export function startInstallmentDueWorker(): QueueWorker | null {
	if (!appConfig.scheduler.enabled) return null;
	const service = container.resolve(INVESTOR_NOTIFICATION_SERVICE_TOKEN);
	const worker = new Worker(INSTALLMENT_DUE_QUEUE_NAME, async () => service.remindInstallmentsDue(), {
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
