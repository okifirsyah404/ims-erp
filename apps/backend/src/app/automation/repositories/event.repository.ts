import { DRIZZLE_TOKEN } from '@di/provider';
import { events } from '@drizzle/schemas/automation.schema';
import { and, asc, eq, gt, inArray, isNull } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { IEventRepository } from '../contracts/event.contract';

/** Drizzle implementation of {@link IEventRepository} (ADR-0034, DB-5-2). */
@injectable()
export class EventRepository implements IEventRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	async create(data: Parameters<IEventRepository['create']>[0]) {
		const now = new Date();
		const [row] = await this.database
			.insert(events)
			.values({ ...data, createdAt: now, updatedAt: now })
			.onConflictDoNothing({ target: events.dedupeKey })
			.returning();
		return row ?? null;
	}

	async findById(id: string) {
		const [row] = await this.database
			.select()
			.from(events)
			.where(and(eq(events.id, id), isNull(events.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async feed({ after, limit, topics }: { after?: string; limit: number; topics: readonly string[] }) {
		if (topics.length === 0) return [];
		// uuidv7 ids are time-ordered, so `id > after` is the cursor.
		return this.database
			.select()
			.from(events)
			.where(and(isNull(events.deletedAt), inArray(events.topic, [...topics]), after ? gt(events.id, after) : undefined))
			.orderBy(asc(events.id))
			.limit(limit);
	}
}
