import { UnrecoverableError, Worker } from 'bullmq';
import { container } from 'tsyringe';
import { queueConnection } from '@providers/queue/queue.connection';
import type { QueueWorker } from '@providers/queue/worker-registry';
import { WEBHOOK_SERVICE_TOKEN } from '../constants/di';
import { WEBHOOK_DELIVERY_QUEUE_NAME, type WebhookDeliveryJobData } from './webhook-delivery.queue';

/**
 * Runs webhook delivery attempts (ADR-0034, BE-5-2). A failed attempt throws
 * so BullMQ retries it with backoff; the 8th failure, an inactive webhook or a
 * creator who lost access stops the round (`failed`, shown in the deliveries
 * list for a manual resend).
 */
export function startWebhookDeliveryWorker(): QueueWorker {
	const service = container.resolve(WEBHOOK_SERVICE_TOKEN);
	const worker = new Worker<WebhookDeliveryJobData>(
		WEBHOOK_DELIVERY_QUEUE_NAME,
		async (job) => {
			const outcome = await service.attempt(job.data.deliveryId, job.attemptsMade + 1);
			if (outcome === 'retry') throw new Error('Webhook delivery failed; retrying');
			if (outcome === 'failed') throw new UnrecoverableError('Webhook delivery failed');
			return outcome;
		},
		{ connection: queueConnection, concurrency: 4 },
	);
	return {
		onError: (listener) => {
			worker.on('error', listener);
		},
		close: () => worker.close(),
	};
}
