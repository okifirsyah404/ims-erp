import { Worker } from 'bullmq';
import { appConfig } from '@config/providers/config';
import { container } from 'tsyringe';
import { queueConnection } from '@providers/queue/queue.connection';
import type { QueueWorker } from '@providers/queue/worker-registry';
import { WORK_REPORT_SERVICE_TOKEN } from '../constants/di';
import { WORK_REPORT_REMINDER_QUEUE_NAME } from './work-report-reminder.queue';

/**
 * Runs the evening daily-report reminder (B-44, LK-3): employees with a
 * login and no report today get an in-app notification. `null` when
 * `scheduler.enabled` is false (tests, scripts). A missed run is not made up:
 * the next evening reminds about the next day.
 */
export function startWorkReportReminderWorker(): QueueWorker | null {
	if (!appConfig.scheduler.enabled) return null;
	const service = container.resolve(WORK_REPORT_SERVICE_TOKEN);
	const worker = new Worker(WORK_REPORT_REMINDER_QUEUE_NAME, async () => service.remindMissing(), {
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
