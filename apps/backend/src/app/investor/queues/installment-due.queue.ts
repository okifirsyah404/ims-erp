import { appConfig } from '@config/providers/config';
import { queueConnection } from '@providers/queue/queue.connection';
import { Queue } from 'bullmq';

/** BullMQ queue carrying the daily investor installment reminder (ERP-0254, decision 16). */
export const INSTALLMENT_DUE_QUEUE_NAME = 'investor-installment-due';

/** Stable scheduler id: re-declared on every boot, it stays one schedule. */
export const INSTALLMENT_DUE_JOB = 'investor-installment-due-daily';

/**
 * Declares the daily schedule on the Asia/Jakarta clock (default 08:00,
 * `SCHEDULER_INVESTOR_INSTALLMENT_DUE_CRON`). Idempotent across boots.
 */
export async function registerInstallmentDueSchedule(): Promise<void> {
	const queue = new Queue(INSTALLMENT_DUE_QUEUE_NAME, { connection: queueConnection });
	await queue.upsertJobScheduler(
		INSTALLMENT_DUE_JOB,
		{ pattern: appConfig.scheduler.investorInstallmentDueCron, tz: 'Asia/Jakarta' },
		{ name: INSTALLMENT_DUE_JOB, data: {}, opts: { removeOnComplete: { count: 30 }, removeOnFail: { count: 30 } } },
	);
	await queue.close();
}
