import { Queue } from 'bullmq';
import { appConfig } from '@config/providers/config';
import { queueConnection } from '@providers/queue/queue.connection';

/** BullMQ queue carrying the morning project-task due reminder (B-35). */
export const TASK_DUE_QUEUE_NAME = 'project-task-due';

/** Stable scheduler id: re-declared on every boot, it stays one schedule. */
export const TASK_DUE_JOB = 'project-task-due-daily';

/**
 * Declares the morning schedule on the Asia/Jakarta clock (default 07:00,
 * `SCHEDULER_PROJECT_TASK_DUE_CRON`). Idempotent across boots and instances.
 */
export async function registerTaskDueSchedule(): Promise<void> {
	const queue = new Queue(TASK_DUE_QUEUE_NAME, { connection: queueConnection });
	await queue.upsertJobScheduler(
		TASK_DUE_JOB,
		{ pattern: appConfig.scheduler.projectTaskDueCron, tz: 'Asia/Jakarta' },
		{ name: TASK_DUE_JOB, data: {}, opts: { removeOnComplete: { count: 30 }, removeOnFail: { count: 30 } } },
	);
	await queue.close();
}
