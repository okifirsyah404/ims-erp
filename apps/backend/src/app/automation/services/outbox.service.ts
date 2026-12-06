import type { TOutboxSelect } from '@drizzle/schemas/automation.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { pinoLogger } from '@providers/logger/logger';
import { inject, injectable } from 'tsyringe';
import { OUTBOX_REPOSITORY_TOKEN } from '../constants/di';
import type { IOutboxRepository, OutboxTopic, TOutboxListQuery } from '../contracts/outbox.contract';

/**
 * The log of business events (M04).
 *
 * @remarks
 * `publish` records the event with the business change and never fails the
 * caller. Delivery to n8n was removed by ADR-0034 (BE-5-1); until registered
 * webhooks land (BE-5-2) events are recorded and listed only.
 */
@injectable()
export class OutboxService {
	constructor(@inject(OUTBOX_REPOSITORY_TOKEN) private readonly repository: IOutboxRepository) {}

	/**
	 * Records an event. Never throws into the caller's flow. With
	 * `dedupeKey`, an event already recorded under that key is not recorded
	 * again (returns `null`).
	 */
	async publish(
		topic: OutboxTopic,
		aggregate: { type: string; id: string },
		data: Record<string, unknown>,
		options: { dedupeKey?: string } = {},
	): Promise<TOutboxSelect | null> {
		try {
			return await this.repository.create({
				topic,
				aggregateType: aggregate.type,
				aggregateId: aggregate.id,
				payload: data,
				status: 'pending',
				dedupeKey: options.dedupeKey ?? null,
			});
		} catch (error) {
			pinoLogger.error({ err: error, topic }, 'outbox publish failed');
			return null;
		}
	}

	list(query: TOutboxListQuery): Promise<TPaginationResult<TOutboxSelect>> {
		return this.repository.paginate(query);
	}

	/** Counts per status. */
	async summary(): Promise<{ counts: Record<string, number> }> {
		return { counts: await this.repository.countByStatus() };
	}
}
