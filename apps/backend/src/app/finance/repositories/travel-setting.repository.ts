import { DRIZZLE_TOKEN } from '@di/provider';
import { travelLimits, travelSettings } from '@drizzle/schemas/finance.schema';
import type { TTx } from '@drizzle/types';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { ITravelSettingRepository } from '../contracts/travel-setting.contract';

/** Drizzle implementation of {@link ITravelSettingRepository} (M09-19). */
@injectable()
export class TravelSettingRepository implements ITravelSettingRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	async findSettings(organizationId: string, tx?: TTx) {
		const [row] = await (tx ?? this.database)
			.select()
			.from(travelSettings)
			.where(and(eq(travelSettings.organizationId, organizationId), isNull(travelSettings.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async saveSettings(
		organizationId: string,
		values: { mealAllowanceInTown: number | null; mealAllowanceOutOfTown: number | null; updatedBy: string },
		tx?: TTx,
	) {
		const db = tx ?? this.database;
		const now = new Date();
		const existing = await this.findSettings(organizationId, tx);
		if (existing) {
			const [updated] = await db
				.update(travelSettings)
				.set({ ...values, updatedAt: now })
				.where(eq(travelSettings.id, existing.id))
				.returning();
			return updated!;
		}
		const [created] = await db
			.insert(travelSettings)
			.values({ organizationId, ...values, createdAt: now, updatedAt: now })
			.returning();
		return created!;
	}

	listLimits(organizationId: string, tx?: TTx) {
		return (tx ?? this.database)
			.select()
			.from(travelLimits)
			.where(and(eq(travelLimits.organizationId, organizationId), isNull(travelLimits.deletedAt)))
			.orderBy(asc(travelLimits.travelCategory));
	}

	async insertLimit(row: Parameters<ITravelSettingRepository['insertLimit']>[0], tx?: TTx) {
		const now = new Date();
		await (tx ?? this.database).insert(travelLimits).values({ ...row, createdAt: now, updatedAt: now });
	}

	async updateLimit(id: string, patch: Parameters<ITravelSettingRepository['updateLimit']>[1], tx?: TTx) {
		await (tx ?? this.database)
			.update(travelLimits)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(travelLimits.id, id), isNull(travelLimits.deletedAt)));
	}

	async removeLimit(id: string, updatedBy: string, tx?: TTx) {
		const now = new Date();
		await (tx ?? this.database)
			.update(travelLimits)
			.set({ updatedBy, deletedAt: now, updatedAt: now })
			.where(and(eq(travelLimits.id, id), isNull(travelLimits.deletedAt)));
	}
}
