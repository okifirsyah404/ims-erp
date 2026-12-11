import { appConfig } from '@config/providers/config';
import type { TEventSelect, TWebhookSelect } from '@drizzle/schemas/automation.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { pinoLogger } from '@providers/logger/logger';
import { openFromText, sealToText, secretKey } from '@shared/crypto/secret-cipher';
import { inject, injectable } from 'tsyringe';
import {
	DELIVERY_DISPATCHER_TOKEN,
	EVENT_REPOSITORY_TOKEN,
	PERMISSION_CHECK_TOKEN,
	WEBHOOK_HTTP_CLIENT_TOKEN,
	WEBHOOK_REPOSITORY_TOKEN,
} from '../constants/di';
import {
	EVENT_TOPICS,
	TOPIC_PERMISSIONS,
	WEBHOOK_TEST_TOPIC,
	type EventTopic,
	type IEventRepository,
} from '../contracts/event.contract';
import {
	WEBHOOK_MAX_ATTEMPTS,
	type IDeliveryDispatcher,
	type IPermissionCheck,
	type IWebhookHttpClient,
	type IWebhookRepository,
	type TCreateWebhookInput,
	type TDeliveryJoined,
	type TDeliveryListQuery,
	type TDeliveryView,
	type TUpdateWebhookInput,
	type TWebhookListQuery,
	type TWebhookView,
} from '../contracts/webhook.contract';
import {
	WebhookDeliveryNotFoundError,
	WebhookNotFoundError,
	WebhookSecretKeyMissingError,
	WebhookTopicError,
	WebhookUrlError,
} from '../errors/automation.errors';
import { newWebhookSecret, webhookUrlProblem } from '../utils/webhook-security';

/** Who is acting on the webhook routes. */
export type TWebhookActor = { userId: string };

/** Resolves display names of creators (the `user` module, by id). */
export type TUserNames = (userIds: string[]) => Promise<Map<string, string>>;

/** Outcome of one attempt, as the queue needs it. */
export type TAttemptOutcome = 'succeeded' | 'retry' | 'failed' | 'skipped';

function toView(row: TWebhookSelect, names: Map<string, string>): TWebhookView {
	return {
		id: row.id,
		name: row.name,
		url: row.url,
		topics: row.topics,
		isActive: row.isActive,
		createdBy: row.createdBy,
		createdByName: row.createdBy ? (names.get(row.createdBy) ?? null) : null,
		lastDeliveryAt: row.lastDeliveryAt,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

export function toDeliveryView(row: TDeliveryJoined): TDeliveryView {
	return {
		id: row.id,
		eventId: row.eventId,
		topic: row.event.topic,
		aggregateType: row.event.aggregateType,
		aggregateId: row.event.aggregateId,
		occurredAt: row.event.createdAt,
		webhookId: row.webhookId,
		webhookName: row.webhook.name,
		status: row.status,
		attempts: row.attempts,
		nextAttemptAt: row.nextAttemptAt,
		lastAttemptAt: row.lastAttemptAt,
		responseStatus: row.responseStatus,
		errorMessage: row.errorMessage,
		payload: row.event.payload,
	};
}

/** The JSON body POSTed for an event (`version: 1`). */
export function deliveryBody(event: TEventSelect): string {
	return JSON.stringify({
		id: event.id,
		topic: event.topic,
		version: 1,
		occurredAt: event.createdAt.toISOString(),
		aggregate: { type: event.aggregateType, id: event.aggregateId },
		data: event.payload,
	});
}

/**
 * Webhooks and their deliveries (ADR-0034, BE-5-2).
 *
 * @remarks
 * - A webhook's topics must be readable by its creator; before every attempt
 *   the creator must still be active and hold the topic's read permission,
 *   otherwise the delivery fails with the reason and the webhook is switched
 *   off.
 * - The signing secret is stored encrypted (`APP_KEY`) and shown
 *   only on create and rotate.
 * - Targets must be https and public (SSRF): checked here on save and by the
 *   HTTP client before every attempt.
 */
@injectable()
export class WebhookService {
	constructor(
		@inject(WEBHOOK_REPOSITORY_TOKEN) private readonly repository: IWebhookRepository,
		@inject(EVENT_REPOSITORY_TOKEN) private readonly events: IEventRepository,
		@inject(DELIVERY_DISPATCHER_TOKEN) private readonly dispatcher: IDeliveryDispatcher,
		@inject(PERMISSION_CHECK_TOKEN) private readonly permissions: IPermissionCheck,
		@inject(WEBHOOK_HTTP_CLIENT_TOKEN) private readonly http: IWebhookHttpClient,
		private readonly config: { secretKey: string | null; allowPrivateTargets: boolean } = {
			secretKey: appConfig.app.key ?? null,
			allowPrivateTargets: appConfig.webhooks.allowPrivateTargets,
		},
		private readonly userNames: TUserNames = async () => new Map(),
	) {}

	private key(): Buffer {
		if (!this.config.secretKey) throw new WebhookSecretKeyMissingError();
		return secretKey(this.config.secretKey, 'APP_KEY');
	}

	private assertUrl(url: string): void {
		const problem = webhookUrlProblem(url, this.config.allowPrivateTargets);
		if (problem) throw new WebhookUrlError(problem);
	}

	private async assertTopics(actor: TWebhookActor, topics: readonly EventTopic[]): Promise<void> {
		for (const topic of new Set(topics)) {
			if (!(await this.permissions.holds(actor.userId, TOPIC_PERMISSIONS[topic]))) throw new WebhookTopicError();
		}
	}

	private async views(rows: TWebhookSelect[]): Promise<TWebhookView[]> {
		const names = await this.userNames([...new Set(rows.flatMap((row) => (row.createdBy ? [row.createdBy] : [])))]);
		return rows.map((row) => toView(row, names));
	}

	/** Topics the caller may subscribe to (for the topic picker). */
	async subscribableTopics(actor: TWebhookActor): Promise<{ topic: EventTopic; permission: string }[]> {
		const result: { topic: EventTopic; permission: string }[] = [];
		for (const topic of EVENT_TOPICS) {
			if (await this.permissions.holds(actor.userId, TOPIC_PERMISSIONS[topic])) result.push({ topic, permission: TOPIC_PERMISSIONS[topic] });
		}
		return result;
	}

	async list(query: TWebhookListQuery): Promise<TPaginationResult<TWebhookView>> {
		const page = await this.repository.paginate(query);
		return { meta: page.meta, data: await this.views(page.data) };
	}

	async create(actor: TWebhookActor, input: TCreateWebhookInput): Promise<{ webhook: TWebhookView; secret: string }> {
		this.assertUrl(input.url);
		await this.assertTopics(actor, input.topics);
		const key = this.key();
		const secret = newWebhookSecret();
		const row = await this.repository.create({
			name: input.name,
			url: input.url,
			topics: [...new Set(input.topics)],
			isActive: input.isActive,
			secretCiphertext: sealToText(secret, key),
			createdBy: actor.userId,
		});
		const [webhook] = await this.views([row]);
		return { webhook: webhook!, secret };
	}

	async update(actor: TWebhookActor, id: string, input: TUpdateWebhookInput): Promise<TWebhookView> {
		const current = await this.repository.findById(id);
		if (!current) throw new WebhookNotFoundError();
		if (input.url !== undefined) this.assertUrl(input.url);
		if (input.topics !== undefined) await this.assertTopics(actor, input.topics);
		const row = await this.repository.update(id, {
			...(input.name !== undefined ? { name: input.name } : {}),
			...(input.url !== undefined ? { url: input.url } : {}),
			...(input.topics !== undefined ? { topics: [...new Set(input.topics)] } : {}),
			...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
		});
		if (!row) throw new WebhookNotFoundError();
		const [view] = await this.views([row]);
		return view!;
	}

	async remove(id: string): Promise<void> {
		if (!(await this.repository.softDelete(id))) throw new WebhookNotFoundError();
	}

	async rotateSecret(id: string): Promise<{ webhook: TWebhookView; secret: string }> {
		const key = this.key();
		const secret = newWebhookSecret();
		const row = await this.repository.update(id, { secretCiphertext: sealToText(secret, key) });
		if (!row) throw new WebhookNotFoundError();
		const [webhook] = await this.views([row]);
		return { webhook: webhook!, secret };
	}

	/** Sends a `webhook.test` event to this webhook only. */
	async test(actor: TWebhookActor, id: string): Promise<TDeliveryView> {
		const webhook = await this.repository.findById(id);
		if (!webhook) throw new WebhookNotFoundError();
		this.key();
		const event = await this.events.create({
			topic: WEBHOOK_TEST_TOPIC,
			aggregateType: 'webhook',
			aggregateId: webhook.id,
			payload: { message: 'Test event from the ERP', webhook: { id: webhook.id, name: webhook.name }, sentBy: actor.userId },
			dedupeKey: null,
		});
		if (!event) throw new WebhookNotFoundError();
		const [delivery] = await this.repository.createDeliveries(event.id, [webhook.id]);
		await this.dispatcher.enqueue(delivery!.id);
		const joined = await this.repository.findDelivery(delivery!.id);
		return toDeliveryView(joined!);
	}

	async deliveries(query: TDeliveryListQuery): Promise<TPaginationResult<TDeliveryView>> {
		const page = await this.repository.paginateDeliveries(query);
		return { meta: page.meta, data: page.data.map(toDeliveryView) };
	}

	/** Starts a new round of attempts for a delivery. */
	async resend(id: string): Promise<TDeliveryView> {
		const delivery = await this.repository.findDelivery(id);
		if (!delivery) throw new WebhookDeliveryNotFoundError();
		await this.repository.resetDelivery(id);
		await this.dispatcher.enqueue(id, { round: String(Date.now()) });
		const joined = await this.repository.findDelivery(id);
		return toDeliveryView(joined!);
	}

	/**
	 * After an event is recorded: one pending delivery per active webhook
	 * subscribed to its topic whose creator may read it. Never throws.
	 */
	async fanOut(event: TEventSelect): Promise<number> {
		try {
			const permission = TOPIC_PERMISSIONS[event.topic as EventTopic];
			if (!permission) return 0;
			const targets: string[] = [];
			for (const webhook of await this.repository.activeForTopic(event.topic)) {
				if (webhook.createdBy && (await this.permissions.holds(webhook.createdBy, permission))) targets.push(webhook.id);
			}
			const deliveries = await this.repository.createDeliveries(event.id, targets);
			for (const delivery of deliveries) {
				await this.dispatcher.enqueue(delivery.id).catch((error: unknown) => {
					pinoLogger.warn({ err: error, deliveryId: delivery.id }, 'webhook delivery not enqueued; resend it from the deliveries list');
				});
			}
			return deliveries.length;
		} catch (error) {
			pinoLogger.error({ err: error, eventId: event.id }, 'webhook fan-out failed');
			return 0;
		}
	}

	/**
	 * One attempt (run by the queue). `attempt` is 1-based; the 8th failed
	 * attempt makes the delivery `failed`. The creator's access is re-checked
	 * first: a creator who left or lost the topic's read permission fails the
	 * delivery and switches the webhook off.
	 */
	async attempt(deliveryId: string, attempt: number, now = new Date()): Promise<TAttemptOutcome> {
		const delivery = await this.repository.findDelivery(deliveryId);
		if (!delivery || delivery.status === 'succeeded') return 'skipped';
		const { webhook, event } = delivery;
		const fail = async (reason: string) => {
			await this.repository.recordAttempt(deliveryId, { status: 'failed', attempts: attempt, responseStatus: null, errorMessage: reason, nextAttemptAt: null });
			return 'failed' as const;
		};
		if (webhook.deletedAt || !webhook.isActive) return fail('Webhook is inactive');
		const permission = event.topic === WEBHOOK_TEST_TOPIC ? null : TOPIC_PERMISSIONS[event.topic as EventTopic];
		const creatorOk = webhook.createdBy && (permission === null || (await this.permissions.holds(webhook.createdBy, permission)));
		if (!creatorOk) {
			await this.repository.update(webhook.id, { isActive: false });
			return fail('The webhook creator lost access; the webhook was switched off');
		}
		let secret: string;
		try {
			secret = openFromText(webhook.secretCiphertext, this.key());
		} catch {
			return fail('The signing secret cannot be read (APP_KEY missing or changed)');
		}
		const result = await this.http.post({ url: webhook.url, secret, eventId: event.id, body: deliveryBody(event) });
		if (result.ok) {
			await this.repository.recordAttempt(deliveryId, { status: 'succeeded', attempts: attempt, responseStatus: result.status, errorMessage: null, nextAttemptAt: null });
			await this.repository.touchLastDelivery(webhook.id, now);
			return 'succeeded';
		}
		const final = attempt >= WEBHOOK_MAX_ATTEMPTS;
		await this.repository.recordAttempt(deliveryId, {
			status: final ? 'failed' : 'pending',
			attempts: attempt,
			responseStatus: result.status,
			errorMessage: result.error,
			nextAttemptAt: final ? null : new Date(now.getTime() + 680_000 * 2 ** (attempt - 1)),
		});
		return final ? 'failed' : 'retry';
	}

	/** Daily retention: events older than 90 days go, with their deliveries. */
	purgeOldEvents(now = new Date()): Promise<number> {
		return this.repository.purgeEventsBefore(new Date(now.getTime() - 90 * 86_400_000));
	}
}
