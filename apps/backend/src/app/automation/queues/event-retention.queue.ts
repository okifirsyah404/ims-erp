import { Queue, Worker } from 'bullmq';
import { appConfig } from '@config/providers/config';
import { container } from 'tsyringe';
import { pinoLogger } from '@providers/logger/logger';
import { queueConnection } from '@providers/queue/queue.connection';
import type { QueueWorker } from '@providers/queue/worker-registry';
import { WEBHOOK_SERVICE_TOKEN } from '../constants/di';

/** Daily purge of business events older than 90 days (ADR-0034, DB-5-2). */
export const EVENT_RETENTION_QUEUE_NAME = 'automation-event-retention';
export const EVENT_RETENTION_JOB = 'event-retention';

/** Registers the daily schedule (Asia/Jakarta clock). */
export async function registerEventRetentionSchedule(): Promise<void> {
	const queue = new Queue(EVENT_RETENTION_QUEUE_NAME, { connection: queueConnection });
	await queue.upsertJobScheduler(
		EVENT_RETENTION_JOB,
		{ pattern: appConfig.scheduler.eventRetentionCron, tz: 'Asia/Jakarta' },
		{ name: EVENT_RETENTION_JOB, data: {}, opts: { removeOnComplete: { count: 30 }, removeOnFail: { count: 30 } } },
	);
	await queue.close();
}

/** `null` unless `scheduler.enabled`. */
export function startEventRetentionWorker(): QueueWorker | null {
	if (!appConfig.scheduler.enabled) return null;
	const service = container.resolve(WEBHOOK_SERVICE_TOKEN);
	const worker = new Worker(
		EVENT_RETENTION_QUEUE_NAME,
		async () => {
			const purged = await service.purgeOldEvents();
			pinoLogger.info({ purged }, 'business events older than 90 days purged');
			return purged;
		},
		{ connection: queueConnection, concurrency: 1 },
	);
	return {
		onError: (listener) => {
			worker.on('error', listener);
		},
		close: () => worker.close(),
	};
}
