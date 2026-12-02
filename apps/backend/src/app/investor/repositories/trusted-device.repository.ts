import { DRIZZLE_TOKEN } from '@di/provider';
import {
	type TrustedDeviceRevokeReason,
	type TTrustedDeviceInsert,
	type TTrustedDeviceSelect,
	trustedDevices,
} from '@drizzle/schemas/investor.schema';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { ITrustedDeviceRepository } from '../contracts/portal.repository.interface';

/** Drizzle implementation of {@link ITrustedDeviceRepository} over `investor.trusted_devices` (IV-9). */
@injectable()
export class TrustedDeviceRepository implements ITrustedDeviceRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	async insert(row: Omit<TTrustedDeviceInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>): Promise<TTrustedDeviceSelect> {
		const now = new Date();
		const [created] = await this.database
			.insert(trustedDevices)
			.values({ ...row, createdAt: now, updatedAt: now })
			.returning();
		return created!;
	}

	private live(investorId: string, now: Date) {
		return and(
			eq(trustedDevices.investorId, investorId),
			isNull(trustedDevices.revokedAt),
			isNull(trustedDevices.deletedAt),
			gt(trustedDevices.expiresAt, now),
		);
	}

	async findLiveByHash(investorId: string, tokenHash: string, now: Date): Promise<TTrustedDeviceSelect | null> {
		const [row] = await this.database
			.select()
			.from(trustedDevices)
			.where(and(this.live(investorId, now), eq(trustedDevices.tokenHash, tokenHash)))
			.limit(1);
		return row ?? null;
	}

	async touch(id: string, at: Date): Promise<void> {
		await this.database.update(trustedDevices).set({ lastUsedAt: at, updatedAt: at }).where(eq(trustedDevices.id, id));
	}

	listLive(investorId: string, now: Date): Promise<TTrustedDeviceSelect[]> {
		return this.database
			.select()
			.from(trustedDevices)
			.where(this.live(investorId, now))
			.orderBy(desc(trustedDevices.verifiedAt));
	}

	async revoke(investorId: string, id: string, reason: TrustedDeviceRevokeReason): Promise<boolean> {
		const now = new Date();
		const rows = await this.database
			.update(trustedDevices)
			.set({ revokedAt: now, revokeReason: reason, updatedAt: now })
			.where(and(eq(trustedDevices.id, id), this.live(investorId, now)))
			.returning({ id: trustedDevices.id });
		return rows.length > 0;
	}
}
