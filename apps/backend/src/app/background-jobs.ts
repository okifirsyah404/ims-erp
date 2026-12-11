import {
	registerEventRetentionSchedule,
	startEventRetentionWorker,
	startWebhookDeliveryWorker,
} from '@app/automation';
import {
	registerSupplierBillDueSchedule,
	startSupplierBillDueWorker,
} from '@app/finance';
import {
	registerPayrollPayDaySchedule,
	registerWorkReportReminderSchedule,
	startAgreementPdfWorker,
	startPayrollPayDayWorker,
	startPayslipPdfWorker,
	startWorkReportReminderWorker,
} from '@app/human-resource';
import {
	registerInstallmentDueSchedule,
	startInstallmentDueWorker,
} from '@app/investor';
import {
	registerLeadFollowUpSchedule,
	registerLicenseDueSchedule,
	startLeadFollowUpWorker,
	startLicenseDueWorker,
} from '@app/project';
import {
	registerQuotationFollowUpSchedule,
	startQuotationFollowUpWorker,
	startQuotationSentWorker,
} from '@app/sale';
import { registerTaskDueSchedule, startTaskDueWorker } from '@app/task';
import { appConfig } from '@config/providers/config';
import { pinoLogger } from '@providers/logger/logger';
import { startMailWorker } from '@providers/mailer/mailer.worker';
import {
	createSchedulerQueue,
	registerSweepSchedules,
} from '@providers/queue/inventory-scheduler.queue';
import { startInventorySchedulerWorker } from '@providers/queue/inventory-scheduler.worker';
import { closeQueueConnection } from '@providers/queue/queue.connection';
import {
	type QueueWorker,
	startWorkers,
	stopWorkers,
} from '@providers/queue/worker-registry';
import {
	createNotificationQueue,
	registerNotificationSchedules,
	startNotificationWorker,
} from './notification';
import { startOrgLogoWorker } from './organization';
import { startAvatarWorker } from './user';

/** A reminder worker and the repeatable job that feeds it. */
type ScheduledJob = {
	/** Log label, e.g. "license.due reminder schedule". */
	label: string;
	/** `null` unless `scheduler.enabled`; then its schedule is skipped too. */
	worker: QueueWorker | null;
	register: () => Promise<unknown>;
};

/** Register a repeatable job; a failure is logged, never fatal at boot. */
async function registerSchedule(
	label: string,
	register: () => Promise<unknown>,
): Promise<void> {
	await register().then(
		() => pinoLogger.info(`${label} registered`),
		(error: unknown) =>
			pinoLogger.error({ err: error }, `${label} not registered`),
	);
}

/**
 * Start every background BullMQ worker and register the repeatable jobs.
 *
 * @remarks
 * Call after the DI graph is populated (the `register*` calls in
 * `src/index.ts`): workers resolve services when they are constructed.
 * Non-fatal: a Redis outage must not take the API down. Workers and schedules
 * behind `scheduler.enabled` (off by default for tests and scripts) are not
 * started at all, so booting without Redis still works. Adding a queue means
 * one entry below, not a new handle and a new shutdown branch.
 */
export async function startBackgroundJobs(): Promise<void> {
	// `null` when no mail transport is configured (tests/scripts without SMTP).
	const mailWorker = startMailWorker();

	// Each `start*Worker` here returns `null` unless `scheduler.enabled`.
	const scheduledJobs: ScheduledJob[] = [
		// ADR-0034 (DB-5-2): daily purge of business events older than 90 days.
		{
			label: 'event retention schedule',
			worker: startEventRetentionWorker(),
			register: registerEventRetentionSchedule,
		},
		// M04: license.due reminders.
		{
			label: 'license.due reminder schedule',
			worker: startLicenseDueWorker(),
			register: registerLicenseDueSchedule,
		},
		// ERP-0066: lead and quotation follow-up reminders.
		{
			label: 'lead follow-up schedule',
			worker: startLeadFollowUpWorker(),
			register: registerLeadFollowUpSchedule,
		},
		{
			label: 'quotation follow-up schedule',
			worker: startQuotationFollowUpWorker(),
			register: registerQuotationFollowUpSchedule,
		},
		// ERP-0012: supplier_bill.due reminders.
		{
			label: 'supplier_bill.due reminder schedule',
			worker: startSupplierBillDueWorker(),
			register: registerSupplierBillDueSchedule,
		},
		// ERP-0120: the daily payroll draft tick.
		{
			label: 'payroll payday schedule',
			worker: startPayrollPayDayWorker(),
			register: registerPayrollPayDaySchedule,
		},
		// B-44 (LK-3): the evening daily-report reminder.
		{
			label: 'daily report reminder schedule',
			worker: startWorkReportReminderWorker(),
			register: registerWorkReportReminderSchedule,
		},
		// ERP-0254: investor installment reminders (H-7, H-0).
		{
			label: 'investor installment reminder schedule',
			worker: startInstallmentDueWorker(),
			register: registerInstallmentDueSchedule,
		},
		// B-35 / ADR-0035: the morning reminder for every task due tomorrow.
		{
			label: 'task due reminder schedule',
			worker: startTaskDueWorker(),
			register: registerTaskDueSchedule,
		},
	];

	startWorkers(
		[
			startAvatarWorker(),
			startOrgLogoWorker(),
			startNotificationWorker(),
			// ADR-0034 (BE-5-2): signed webhook deliveries with retries.
			startWebhookDeliveryWorker(),
			// ERP-0067: SPH PDF + `quotation.sent` after a quotation is sent.
			startQuotationSentWorker(),
			// ERP-0121: the employment agreement PDF after an invite is claimed.
			startAgreementPdfWorker(),
			// ERP-0122: payslip PDFs after a payroll period is approved.
			startPayslipPdfWorker(),
			...(mailWorker ? [mailWorker] : []),
			...scheduledJobs.flatMap((job) => (job.worker ? [job.worker] : [])),
		],
		(error) => pinoLogger.error({ err: error }, 'background worker error'),
	);

	for (const job of scheduledJobs) {
		if (job.worker) await registerSchedule(job.label, job.register);
	}
	if (mailWorker) {
		pinoLogger.info('mail worker started (SMTP transport)');
	}

	// Recurring sweeps (S4): late returns and guest-PII retention.
	const inventoryScheduler = startInventorySchedulerWorker();
	if (inventoryScheduler) {
		inventoryScheduler.worker.on('error', (error) => {
			pinoLogger.error({ err: error }, 'inventory scheduler error');
		});
		await registerSweepSchedules(createSchedulerQueue());
		pinoLogger.info(
			'inventory scheduler registered (late sweep + PII retention)',
		);
	}

	// Notification retention (ERP-0047): hard-deletes read rows past the
	// window. Same `scheduler.enabled` switch as the sweeps above.
	if (appConfig.scheduler.enabled) {
		await registerNotificationSchedules(createNotificationQueue());
		pinoLogger.info('notification retention schedule registered');
	}
}

/**
 * Stop every worker, then the shared queue connection they borrow: closing
 * the connection while a worker is still draining would abort in-flight jobs.
 */
export async function stopBackgroundJobs(): Promise<void> {
	for (const error of await stopWorkers()) {
		pinoLogger.error({ err: error }, 'background worker failed to close');
	}
	await closeQueueConnection();
}
