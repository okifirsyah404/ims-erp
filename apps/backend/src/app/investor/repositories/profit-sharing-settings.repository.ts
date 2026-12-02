import { DRIZZLE_TOKEN } from '@di/provider';
import {
	profitSharingPeriods,
	profitSharingSettings,
	type TProfitSharingSettingsInsert,
	type TProfitSharingSettingsSelect,
} from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { IProfitSharingSettingsRepository } from '../contracts/profit-sharing.repository.interface';

/** Drizzle implementation of {@link IProfitSharingSettingsRepository} over `investor.profit_sharing_settings`. */
@injectable()
export class ProfitSharingSettingsRepository implements IProfitSharingSettingsRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private db(tx?: TTx): BunSQLDatabase | TTx {
		return tx ?? this.database;
	}

	listAll(tx?: TTx): Promise<TProfitSharingSettingsSelect[]> {
		return this.db(tx)
			.select()
			.from(profitSharingSettings)
			.where(isNull(profitSharingSettings.deletedAt))
			.orderBy(desc(profitSharingSettings.effectiveFrom));
	}

	async insert(
		row: Omit<TProfitSharingSettingsInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
		tx?: TTx,
	): Promise<TProfitSharingSettingsSelect> {
		const now = new Date();
		const [created] = await this.db(tx)
			.insert(profitSharingSettings)
			.values({ ...row, createdAt: now, updatedAt: now })
			.returning();
		return created!;
	}

	async update(id: string, patch: Partial<TProfitSharingSettingsInsert>, tx?: TTx): Promise<TProfitSharingSettingsSelect | null> {
		const [row] = await this.db(tx)
			.update(profitSharingSettings)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(profitSharingSettings.id, id), isNull(profitSharingSettings.deletedAt)))
			.returning();
		return row ?? null;
	}

	async softDelete(id: string, tx?: TTx): Promise<void> {
		const now = new Date();
		await this.db(tx)
			.update(profitSharingSettings)
			.set({ deletedAt: now, updatedAt: now })
			.where(and(eq(profitSharingSettings.id, id), isNull(profitSharingSettings.deletedAt)));
	}

	async isUsed(id: string, tx?: TTx): Promise<boolean> {
		const [row] = await this.db(tx)
			.select({ id: profitSharingPeriods.id })
			.from(profitSharingPeriods)
			.where(and(eq(profitSharingPeriods.settingsId, id), isNull(profitSharingPeriods.deletedAt)))
			.limit(1);
		return !!row;
	}
}
