import { Queue } from 'bullmq';
import { appConfig } from '@config/providers/config';
import { queueConnection } from '@providers/queue/queue.connection';

/** BullMQ queue carrying the evening daily-report reminder (B-44, LK-3). */
export const WORK_REPORT_REMINDER_QUEUE_NAME = 'work-report-reminder';

/** Stable scheduler id: re-declared on every boot, it stays one schedule. */
export const WORK_REPORT_REMINDER_JOB = 'work-report-reminder-daily';

/**
 * Declares the evening schedule on the Asia/Jakarta clock (default 16:00,
 * `SCHEDULER_WORK_REPORT_REMINDER_CRON`). Idempotent across boots.
 */
export async function registerWorkReportReminderSchedule(): Promise<void> {
	const queue = new Queue(WORK_REPORT_REMINDER_QUEUE_NAME, { connection: queueConnection });
	await queue.upsertJobScheduler(
		WORK_REPORT_REMINDER_JOB,
		{ pattern: appConfig.scheduler.workReportReminderCron, tz: 'Asia/Jakarta' },
		{ name: WORK_REPORT_REMINDER_JOB, data: {}, opts: { removeOnComplete: { count: 30 }, removeOnFail: { count: 30 } } },
	);
	await queue.close();
}
