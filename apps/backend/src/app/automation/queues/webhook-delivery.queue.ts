import { Queue } from 'bullmq';
import { queueConnection } from '@providers/queue/queue.connection';
import { WEBHOOK_MAX_ATTEMPTS, type IDeliveryDispatcher } from '../contracts/webhook.contract';

/** BullMQ queue running webhook delivery attempts (ADR-0034, BE-5-2). */
export const WEBHOOK_DELIVERY_QUEUE_NAME = 'automation-webhook-delivery';

export type WebhookDeliveryJobData = { deliveryId: string };

/**
 * Exponential backoff whose 8 attempts span about 24 hours: the waits are
 * 680 s x (1 + 2 + ... + 2^6), about 24 h before the 8th try.
 */
export const WEBHOOK_BACKOFF_MS = 680_000;

let queue: Queue<WebhookDeliveryJobData> | null = null;

function deliveryQueue(): Queue<WebhookDeliveryJobData> {
	queue ??= new Queue<WebhookDeliveryJobData>(WEBHOOK_DELIVERY_QUEUE_NAME, {
		connection: queueConnection,
		defaultJobOptions: {
			attempts: WEBHOOK_MAX_ATTEMPTS,
			backoff: { type: 'exponential', delay: WEBHOOK_BACKOFF_MS },
			removeOnComplete: { age: 86_400, count: 1_000 },
			removeOnFail: { age: 7 * 86_400 },
		},
	});
	return queue;
}

/**
 * {@link IDeliveryDispatcher} over BullMQ. The job id is the delivery id plus
 * the round, so one round is queued at most once and a resend starts a new one.
 */
export class BullDeliveryDispatcher implements IDeliveryDispatcher {
	async enqueue(deliveryId: string, options: { round?: string } = {}): Promise<void> {
		await deliveryQueue().add('deliver', { deliveryId }, { jobId: `delivery-${deliveryId}-${options.round ?? '0'}` });
	}
}
