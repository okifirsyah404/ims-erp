import { z } from 'zod';
import type { TPaginationResult } from '@ims-erp/common';
import {
	WEBHOOK_DELIVERY_STATUSES,
	type TEventSelect,
	type TWebhookDeliverySelect,
	type TWebhookSelect,
	type WebhookDeliveryStatus,
} from '@drizzle/schemas/automation.schema';
import { docEnum, docId, docTimestamp, docUserId } from '@http/openapi-fields';
import { EVENT_TOPICS } from './event.contract';

/**
 * Webhooks (ADR-0034, BE-5-2): staff with `integration:manage` register URLs
 * that receive business events; each event becomes one delivery per webhook,
 * signed with the webhook's secret and retried 8 times over about 24 hours.
 */

/** Attempts per delivery round before it is `failed`. */
export const WEBHOOK_MAX_ATTEMPTS = 8;

const topicsSchema = z
	.array(z.enum(EVENT_TOPICS))
	.min(1)
	.max(EVENT_TOPICS.length)
	.describe('Topics to receive; only topics you may read');

export const createWebhookSchema = z.object({
	name: z.string().trim().min(1).max(100).describe('Webhook name, e.g. "n8n quotation flow"'),
	url: z.string().trim().min(1).max(2000).describe('https URL that receives the POSTed events'),
	topics: topicsSchema,
	isActive: z.boolean().default(true).describe('Inactive webhooks receive nothing'),
});
export type TCreateWebhookInput = z.output<typeof createWebhookSchema>;

export const updateWebhookSchema = createWebhookSchema.partial();
export type TUpdateWebhookInput = z.output<typeof updateWebhookSchema>;

export const webhookListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
});
export type TWebhookListQuery = z.output<typeof webhookListQuerySchema>;

export const deliveryListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	webhookId: z.uuid().optional().describe('Only deliveries to this webhook'),
	topic: z.enum(EVENT_TOPICS).optional().describe('Only deliveries of this topic'),
	status: z.enum(WEBHOOK_DELIVERY_STATUSES).optional().describe('`pending`, `succeeded` or `failed`'),
});
export type TDeliveryListQuery = z.output<typeof deliveryListQuerySchema>;

export const webhookIdParamSchema = z.object({ id: z.uuid().describe('Webhook id') });
export const deliveryIdParamSchema = z.object({ id: z.uuid().describe('Delivery id') });

/** A webhook as listed; never its secret. */
export const webhookViewSchema = z
	.object({
		id: docId('Webhook id'),
		name: z.string().describe('Webhook name'),
		url: z.string().describe('Target URL'),
		topics: z.array(z.string()).describe('Subscribed topics'),
		isActive: z.boolean().describe('false: receives nothing (switched off, or its creator lost access)'),
		createdBy: docUserId('Creator; deliveries need their live read permission').nullable(),
		createdByName: z.string().nullable().describe('Display name of the creator'),
		lastDeliveryAt: docTimestamp('Last successful delivery').nullable(),
		createdAt: docTimestamp('When it was registered'),
		updatedAt: docTimestamp(),
	})
	.meta({ id: 'Webhook' });
export type TWebhookView = Omit<z.output<typeof webhookViewSchema>, 'lastDeliveryAt' | 'createdAt' | 'updatedAt'> & {
	lastDeliveryAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
};

/** The webhook with its signing secret, returned once on create and rotate. */
export const webhookWithSecretSchema = z.object({
	webhook: webhookViewSchema,
	secret: z.string().describe('Signing secret (`whsec_…`). Shown once: verify `X-Webhook-Signature` with it.'),
});

/** One delivery as listed. */
export const deliveryViewSchema = z
	.object({
		id: docId('Delivery id'),
		eventId: docId('Event id (also `X-Webhook-Id`)'),
		topic: z.string().describe('Event topic'),
		aggregateType: z.string().nullable().describe('Kind of record the event is about'),
		aggregateId: z.string().nullable().describe('Id of that record'),
		occurredAt: docTimestamp('When the event occurred'),
		webhookId: docId('Target webhook'),
		webhookName: z.string().describe('Target webhook name'),
		status: docEnum(WEBHOOK_DELIVERY_STATUSES, '`pending`, `succeeded` or `failed`'),
		attempts: z.number().int().describe('Attempts in the current round'),
		nextAttemptAt: docTimestamp('Next retry while pending').nullable(),
		lastAttemptAt: docTimestamp('Last attempt').nullable(),
		responseStatus: z.number().int().nullable().describe('HTTP status of the last attempt; null when not reached'),
		errorMessage: z.string().nullable().describe('Why the last attempt failed'),
		payload: z.record(z.string(), z.unknown()).describe('The event data as sent; may hold customer contact data'),
	})
	.meta({ id: 'WebhookDelivery' });
export type TDeliveryView = Omit<z.output<typeof deliveryViewSchema>, 'occurredAt' | 'nextAttemptAt' | 'lastAttemptAt'> & {
	occurredAt: Date;
	nextAttemptAt: Date | null;
	lastAttemptAt: Date | null;
};

/** Topics the caller may subscribe to, with their read permission. */
export const subscribableTopicSchema = z.object({
	topic: docEnum(EVENT_TOPICS, 'Topic'),
	permission: z.string().describe('Read permission a webhook creator needs'),
});

export type TDeliveryJoined = TWebhookDeliverySelect & { event: TEventSelect; webhook: TWebhookSelect };

/** Persistence port of `automation.webhooks` and `automation.webhook_deliveries`. */
export interface IWebhookRepository {
	paginate(query: TWebhookListQuery): Promise<TPaginationResult<TWebhookSelect>>;
	findById(id: string): Promise<TWebhookSelect | null>;
	create(data: Pick<TWebhookSelect, 'name' | 'url' | 'secretCiphertext' | 'topics' | 'isActive' | 'createdBy'>): Promise<TWebhookSelect>;
	update(id: string, patch: Partial<Pick<TWebhookSelect, 'name' | 'url' | 'topics' | 'isActive' | 'secretCiphertext'>>): Promise<TWebhookSelect | null>;
	softDelete(id: string): Promise<boolean>;
	/** Live, active webhooks subscribed to a topic. */
	activeForTopic(topic: string): Promise<TWebhookSelect[]>;
	touchLastDelivery(id: string, at: Date): Promise<void>;
	/** One pending delivery per webhook; existing (event, webhook) pairs are skipped. */
	createDeliveries(eventId: string, webhookIds: readonly string[]): Promise<TWebhookDeliverySelect[]>;
	findDelivery(id: string): Promise<TDeliveryJoined | null>;
	paginateDeliveries(query: TDeliveryListQuery): Promise<TPaginationResult<TDeliveryJoined>>;
	recordAttempt(
		id: string,
		outcome: { status: WebhookDeliveryStatus; attempts: number; responseStatus: number | null; errorMessage: string | null; nextAttemptAt: Date | null },
	): Promise<void>;
	/** Starts a new round: pending, 0 attempts. */
	resetDelivery(id: string): Promise<void>;
	/** Soft-deletes events older than `before`, then purges them with their deliveries; returns the purged count. */
	purgeEventsBefore(before: Date): Promise<number>;
}

/** Port to the background queue that runs the delivery attempts. */
export interface IDeliveryDispatcher {
	enqueue(deliveryId: string, options?: { round?: string }): Promise<void>;
}

/** Live permission check of a webhook creator. */
export interface IPermissionCheck {
	holds(userId: string, permission: string): Promise<boolean>;
}

/** Outcome of one HTTP attempt. */
export type TDeliveryAttemptResult = { ok: true; status: number } | { ok: false; status: number | null; error: string };

/** Port to the outgoing HTTP call (signed POST, SSRF-guarded). */
export interface IWebhookHttpClient {
	post(input: { url: string; secret: string; eventId: string; body: string }): Promise<TDeliveryAttemptResult>;
}
