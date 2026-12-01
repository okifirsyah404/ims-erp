import { DRIZZLE_TOKEN } from '@di/provider';
import {
	freelanceWageDays,
	freelanceWages,
	type TFreelanceWageDaySelect,
	type TFreelanceWageInsert,
	type TFreelanceWageSelect,
} from '@drizzle/schemas/human-resource.schema';
import type { TTx } from '@drizzle/types';
import { and, asc, count, desc, eq, gte, inArray, isNull, lte, or, type SQL } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { IFreelanceWageRepository, TPaidDay } from '../contracts/freelance-wage.contract';

/** Jakarta midnight bounds of a business date (unix-ms comparisons on `created_at`). */
const jakartaStart = (date: string) => new Date(`${date}T00:00:00+07:00`);
const jakartaEnd = (date: string) => new Date(`${date}T23:59:59.999+07:00`);

/** Drizzle implementation of {@link IFreelanceWageRepository} (M09-18). */
@injectable()
export class FreelanceWageRepository implements IFreelanceWageRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private db(tx?: TTx): BunSQLDatabase | TTx {
		return tx ?? this.database;
	}

	private scoped(organizationId: string | null, id: string): SQL | undefined {
		return and(
			eq(freelanceWages.id, id),
			isNull(freelanceWages.deletedAt),
			organizationId === null ? undefined : eq(freelanceWages.organizationId, organizationId),
		);
	}

	async insert(row: Omit<TFreelanceWageInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>, tx: TTx): Promise<TFreelanceWageSelect> {
		const now = new Date();
		const [created] = await tx
			.insert(freelanceWages)
			.values({ ...row, createdAt: now, updatedAt: now })
			.returning();
		return created;
	}

	async insertDays(rows: Parameters<IFreelanceWageRepository['insertDays']>[0], tx: TTx): Promise<void> {
		if (rows.length === 0) return;
		const now = new Date();
		await tx.insert(freelanceWageDays).values(rows.map((row) => ({ ...row, createdAt: now, updatedAt: now })));
	}

	async findById(organizationId: string | null, id: string, tx?: TTx): Promise<TFreelanceWageSelect | null> {
		const [row] = await this.db(tx).select().from(freelanceWages).where(this.scoped(organizationId, id)).limit(1);
		return row ?? null;
	}

	async lockById(organizationId: string | null, id: string, tx: TTx): Promise<TFreelanceWageSelect | null> {
		const [row] = await tx.select().from(freelanceWages).where(this.scoped(organizationId, id)).limit(1).for('update');
		return row ?? null;
	}

	async update(id: string, patch: Partial<TFreelanceWageInsert>, tx: TTx): Promise<TFreelanceWageSelect | null> {
		const [row] = await tx
			.update(freelanceWages)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(freelanceWages.id, id), isNull(freelanceWages.deletedAt)))
			.returning();
		return row ?? null;
	}

	async releaseDays(freelanceWageId: string, tx: TTx): Promise<void> {
		const now = new Date();
		await tx
			.update(freelanceWageDays)
			.set({ deletedAt: now, updatedAt: now })
			.where(and(eq(freelanceWageDays.freelanceWageId, freelanceWageId), isNull(freelanceWageDays.deletedAt)));
	}

	async paidDays(employeeIds: string[], from: string, to: string, tx?: TTx): Promise<TPaidDay[]> {
		if (employeeIds.length === 0) return [];
		return this.db(tx)
			.select({
				employeeId: freelanceWageDays.employeeId,
				workDate: freelanceWageDays.workDate,
				freelanceWageId: freelanceWageDays.freelanceWageId,
			})
			.from(freelanceWageDays)
			.where(
				and(
					inArray(freelanceWageDays.employeeId, employeeIds),
					gte(freelanceWageDays.workDate, from),
					lte(freelanceWageDays.workDate, to),
					isNull(freelanceWageDays.deletedAt),
				),
			);
	}

	async daysOf(freelanceWageIds: string[]): Promise<TFreelanceWageDaySelect[]> {
		if (freelanceWageIds.length === 0) return [];
		// A voided wage keeps showing the days it covered, so soft-deleted days are included.
		return this.database
			.select()
			.from(freelanceWageDays)
			.where(inArray(freelanceWageDays.freelanceWageId, freelanceWageIds))
			.orderBy(asc(freelanceWageDays.workDate));
	}

	async listForPeriod(employeeIds: string[], from: string, to: string): Promise<TFreelanceWageSelect[]> {
		if (employeeIds.length === 0) return [];
		return this.database
			.select()
			.from(freelanceWages)
			.where(
				and(
					inArray(freelanceWages.employeeId, employeeIds),
					isNull(freelanceWages.deletedAt),
					or(
						and(eq(freelanceWages.rateType, 'daily'), lte(freelanceWages.periodFrom, to), gte(freelanceWages.periodTo, from)),
						and(
							eq(freelanceWages.rateType, 'lump_sum'),
							gte(freelanceWages.createdAt, jakartaStart(from)),
							lte(freelanceWages.createdAt, jakartaEnd(to)),
						),
					),
				),
			)
			.orderBy(desc(freelanceWages.createdAt));
	}

	async pageForEmployee(employeeId: string, page: number, limit: number): Promise<{ rows: TFreelanceWageSelect[]; total: number }> {
		const where = and(eq(freelanceWages.employeeId, employeeId), isNull(freelanceWages.deletedAt));
		const [{ value: total }] = await this.database.select({ value: count() }).from(freelanceWages).where(where);
		const rows = await this.database
			.select()
			.from(freelanceWages)
			.where(where)
			.orderBy(desc(freelanceWages.createdAt))
			.limit(limit)
			.offset((page - 1) * limit);
		return { rows, total };
	}
}
