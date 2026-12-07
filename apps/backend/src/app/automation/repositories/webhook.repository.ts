import { DRIZZLE_TOKEN } from '@di/provider';
import { events, webhookDeliveries, webhooks } from '@drizzle/schemas/automation.schema';
import { and, arrayContains, count, desc, eq, isNotNull, isNull, lt } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import { paginationResult } from '@utils/pagination.util';
import type { IWebhookRepository, TDeliveryListQuery, TWebhookListQuery } from '../contracts/webhook.contract';

/** Drizzle implementation of {@link IWebhookRepository} (ADR-0034, DB-5-2). */
@injectable()
export class WebhookRepository implements IWebhookRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	async paginate({ page, limit }: TWebhookListQuery) {
		const where = isNull(webhooks.deletedAt);
		const [[total], data] = await Promise.all([
			this.database.select({ value: count() }).from(webhooks).where(where),
			this.database
				.select()
				.from(webhooks)
				.where(where)
				.orderBy(desc(webhooks.createdAt))
				.limit(limit)
				.offset((page - 1) * limit),
		]);
		return paginationResult({ page, limit }, total?.value ?? 0, data);
	}

	async findById(id: string) {
		const [row] = await this.database
			.select()
			.from(webhooks)
			.where(and(eq(webhooks.id, id), isNull(webhooks.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async create(data: Parameters<IWebhookRepository['create']>[0]) {
		const now = new Date();
		const [row] = await this.database
			.insert(webhooks)
			.values({ ...data, createdAt: now, updatedAt: now })
			.returning();
		return row!;
	}

	async update(id: string, patch: Parameters<IWebhookRepository['update']>[1]) {
		const [row] = await this.database
			.update(webhooks)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(webhooks.id, id), isNull(webhooks.deletedAt)))
			.returning();
		return row ?? null;
	}

	async softDelete(id: string) {
		const now = new Date();
		const rows = await this.database
			.update(webhooks)
			.set({ deletedAt: now, isActive: false, updatedAt: now })
			.where(and(eq(webhooks.id, id), isNull(webhooks.deletedAt)))
			.returning({ id: webhooks.id });
		return rows.length > 0;
	}

	activeForTopic(topic: string) {
		return this.database
			.select()
			.from(webhooks)
			.where(and(isNull(webhooks.deletedAt), eq(webhooks.isActive, true), arrayContains(webhooks.topics, [topic])));
	}

	async touchLastDelivery(id: string, at: Date) {
		await this.database.update(webhooks).set({ lastDeliveryAt: at }).where(eq(webhooks.id, id));
	}

	async createDeliveries(eventId: string, webhookIds: readonly string[]) {
		if (webhookIds.length === 0) return [];
		const now = new Date();
		return this.database
			.insert(webhookDeliveries)
			.values(webhookIds.map((webhookId) => ({ eventId, webhookId, status: 'pending' as const, attempts: 0, createdAt: now, updatedAt: now })))
			.onConflictDoNothing({ target: [webhookDeliveries.eventId, webhookDeliveries.webhookId] })
			.returning();
	}

	private joined() {
		return this.database
			.select({ delivery: webhookDeliveries, event: events, webhook: webhooks })
			.from(webhookDeliveries)
			.innerJoin(events, eq(events.id, webhookDeliveries.eventId))
			.innerJoin(webhooks, eq(webhooks.id, webhookDeliveries.webhookId));
	}

	async findDelivery(id: string) {
		const [row] = await this.joined()
			.where(and(eq(webhookDeliveries.id, id), isNull(webhookDeliveries.deletedAt)))
			.limit(1);
		return row ? { ...row.delivery, event: row.event, webhook: row.webhook } : null;
	}

	async paginateDeliveries({ page, limit, webhookId, topic, status }: TDeliveryListQuery) {
		const where = and(
			isNull(webhookDeliveries.deletedAt),
			isNull(events.deletedAt),
			webhookId ? eq(webhookDeliveries.webhookId, webhookId) : undefined,
			topic ? eq(events.topic, topic) : undefined,
			status ? eq(webhookDeliveries.status, status) : undefined,
		);
		const [[total], rows] = await Promise.all([
			this.database
				.select({ value: count() })
				.from(webhookDeliveries)
				.innerJoin(events, eq(events.id, webhookDeliveries.eventId))
				.where(where),
			this.joined()
				.where(where)
				.orderBy(desc(webhookDeliveries.createdAt), desc(webhookDeliveries.id))
				.limit(limit)
				.offset((page - 1) * limit),
		]);
		return paginationResult(
			{ page, limit },
			total?.value ?? 0,
			rows.map((row) => ({ ...row.delivery, event: row.event, webhook: row.webhook })),
		);
	}

	async recordAttempt(id: string, outcome: Parameters<IWebhookRepository['recordAttempt']>[1]) {
		const now = new Date();
		await this.database
			.update(webhookDeliveries)
			.set({
				status: outcome.status,
				attempts: outcome.attempts,
				responseStatus: outcome.responseStatus,
				errorMessage: outcome.errorMessage?.slice(0, 500) ?? null,
				nextAttemptAt: outcome.nextAttemptAt,
				lastAttemptAt: now,
				updatedAt: now,
			})
			.where(eq(webhookDeliveries.id, id));
	}

	async resetDelivery(id: string) {
		await this.database
			.update(webhookDeliveries)
			.set({ status: 'pending', attempts: 0, nextAttemptAt: new Date(), errorMessage: null, updatedAt: new Date() })
			.where(eq(webhookDeliveries.id, id));
	}

	/**
	 * The named purge exception (integrity-and-consistency.md): events older
	 * than `before` are soft-deleted, then hard-deleted; their deliveries go
	 * with them through `ON DELETE CASCADE`.
	 */
	async purgeEventsBefore(before: Date) {
		return this.database.transaction(async (tx) => {
			const now = new Date();
			await tx
				.update(events)
				.set({ deletedAt: now, updatedAt: now })
				.where(and(isNull(events.deletedAt), lt(events.createdAt, before)));
			const purged = await tx
				.delete(events)
				.where(and(isNotNull(events.deletedAt), lt(events.createdAt, before)))
				.returning({ id: events.id });
			return purged.length;
		});
	}
}

