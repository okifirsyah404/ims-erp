import type { TEventSelect } from '@drizzle/schemas/automation.schema';
import { pinoLogger } from '@providers/logger/logger';
import { inject, injectable } from 'tsyringe';
import { EVENT_NOTIFIER_TOKEN } from '@app/notification/constants/di';
import { EVENT_REPOSITORY_TOKEN, WEBHOOK_FANOUT_TOKEN } from '../constants/di';
import { EVENT_TOPICS, TOPIC_PERMISSIONS, type EventTopic, type IEventRepository, type TEventFeedQuery } from '../contracts/event.contract';

/** Fans a recorded event out to the subscribed webhooks (implemented by the webhook service). */
export interface IWebhookFanOut {
	fanOut(event: TEventSelect): Promise<number>;
}

/** One event as the feed returns it (the same envelope a webhook receives). */
export type TFeedEvent = {
	id: string;
	topic: string;
	version: 1;
	occurredAt: Date;
	aggregate: { type: string | null; id: string | null };
	data: Record<string, unknown>;
};

/**
 * Publishes and serves business events (ADR-0034, BE-5-2; was the n8n outbox).
 *
 * @remarks
 * `publish` records the event in `automation.events` with the business change,
 * then fans it out to the subscribed webhooks and hands it to the ERP's own
 * notifier (BE-6-1); no step ever fails the caller. `feed` serves the events the caller may read, ascending by id.
 */
@injectable()
export class EventService {
	constructor(
		@inject(EVENT_REPOSITORY_TOKEN) private readonly repository: IEventRepository,
		@inject(WEBHOOK_FANOUT_TOKEN) private readonly webhooks: IWebhookFanOut = { fanOut: async () => 0 },
		/** ADR-0034 (BE-6-1): the ERP's own staff notices and customer emails. */
		@inject(EVENT_NOTIFIER_TOKEN) private readonly notifier: { onEvent(event: TEventSelect): Promise<void> } = { onEvent: async () => {} },
	) {}

	/**
	 * Records an event and queues its webhook deliveries. Never throws into
	 * the caller's flow. With `dedupeKey`, an event already recorded under that
	 * key is not recorded again (returns `null`).
	 */
	async publish(
		topic: EventTopic,
		aggregate: { type: string; id: string },
		data: Record<string, unknown>,
		options: { dedupeKey?: string } = {},
	): Promise<TEventSelect | null> {
		try {
			const event = await this.repository.create({
				topic,
				aggregateType: aggregate.type,
				aggregateId: aggregate.id,
				payload: data,
				dedupeKey: options.dedupeKey ?? null,
			});
			if (event) await Promise.all([this.webhooks.fanOut(event), this.notifier.onEvent(event)]);
			return event;
		} catch (error) {
			pinoLogger.error({ err: error, topic }, 'event publish failed');
			return null;
		}
	}

	/**
	 * The event feed: live events after the cursor, ascending, only topics the
	 * caller may read (roles and, for a personal key, its scope).
	 *
	 * @param canRead - Whether the caller holds a `resource:read` permission
	 */
	async feed(canRead: (permission: string) => Promise<boolean>, query: TEventFeedQuery): Promise<{ events: TFeedEvent[]; nextCursor: string | null }> {
		const topics: EventTopic[] = [];
		for (const topic of query.topic ? [query.topic] : EVENT_TOPICS) {
			if (await canRead(TOPIC_PERMISSIONS[topic])) topics.push(topic);
		}
		const rows = await this.repository.feed({ after: query.after, limit: query.limit, topics });
		return {
			events: rows.map((row) => ({
				id: row.id,
				topic: row.topic,
				version: 1,
				occurredAt: row.createdAt,
				aggregate: { type: row.aggregateType, id: row.aggregateId },
				data: row.payload,
			})),
			nextCursor: rows[rows.length - 1]?.id ?? query.after ?? null,
		};
	}
}
