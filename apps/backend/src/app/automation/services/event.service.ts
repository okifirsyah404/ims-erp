import type { TEventSelect } from '@drizzle/schemas/automation.schema';
import { pinoLogger } from '@providers/logger/logger';
import { inject, injectable } from 'tsyringe';
import { EVENT_REPOSITORY_TOKEN } from '../constants/di';
import type { EventTopic, IEventRepository } from '../contracts/event.contract';

/**
 * Publishes business events (ADR-0034, BE-5-2; was the n8n outbox service).
 *
 * @remarks
 * `publish` records the event in `automation.events` with the business change
 * and never fails the caller. Webhook deliveries are fanned out by the
 * webhook service after the event is recorded.
 */
@injectable()
export class EventService {
	constructor(@inject(EVENT_REPOSITORY_TOKEN) private readonly repository: IEventRepository) {}

	/**
	 * Records an event. Never throws into the caller's flow. With
	 * `dedupeKey`, an event already recorded under that key is not recorded
	 * again (returns `null`).
	 */
	async publish(
		topic: EventTopic,
		aggregate: { type: string; id: string },
		data: Record<string, unknown>,
		options: { dedupeKey?: string } = {},
	): Promise<TEventSelect | null> {
		try {
			return await this.repository.create({
				topic,
				aggregateType: aggregate.type,
				aggregateId: aggregate.id,
				payload: data,
				dedupeKey: options.dedupeKey ?? null,
			});
		} catch (error) {
			pinoLogger.error({ err: error, topic }, 'event publish failed');
			return null;
		}
	}
}
