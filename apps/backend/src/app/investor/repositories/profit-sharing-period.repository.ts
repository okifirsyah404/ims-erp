import { DRIZZLE_TOKEN } from '@di/provider';
import {
	agreements,
	fundTransactions,
	investors,
	type ProfitSharingLineStatus,
	type ProfitSharingPeriodStatus,
	profitSharingLines,
	profitSharingPeriods,
	type TProfitSharingLineInsert,
	type TProfitSharingLineSelect,
	type TProfitSharingPeriodInsert,
	type TProfitSharingPeriodSelect,
} from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, getTableColumns, gt, gte, inArray, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { TProfitShareLineRow, TProfitSharingLineView } from '../contracts/profit-sharing.contract';
import type { IProfitSharingPeriodRepository, TCapitalMovementRow } from '../contracts/profit-sharing.repository.interface';

type TNew<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

const livePeriod = and(isNull(profitSharingPeriods.deletedAt), ne(profitSharingPeriods.status, 'cancelled'));

/**
 * Drizzle implementation of {@link IProfitSharingPeriodRepository}: the
 * profit-sharing periods, their lines, and the capital movements the average
 * daily capital is computed from.
 */
@injectable()
export class ProfitSharingPeriodRepository implements IProfitSharingPeriodRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private db(tx?: TTx): BunSQLDatabase | TTx {
		return tx ?? this.database;
	}

	/* ------------------------------------------------------------ periods */

	async insert(row: TNew<TProfitSharingPeriodInsert>, tx?: TTx): Promise<TProfitSharingPeriodSelect> {
		const now = new Date();
		const [created] = await this.db(tx)
			.insert(profitSharingPeriods)
			.values({ ...row, createdAt: now, updatedAt: now })
			.returning();
		return created!;
	}

	async findById(id: string, tx?: TTx): Promise<TProfitSharingPeriodSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(profitSharingPeriods)
			.where(and(eq(profitSharingPeriods.id, id), isNull(profitSharingPeriods.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async lockById(id: string, tx: TTx): Promise<TProfitSharingPeriodSelect | null> {
		const [row] = await tx
			.select()
			.from(profitSharingPeriods)
			.where(and(eq(profitSharingPeriods.id, id), isNull(profitSharingPeriods.deletedAt)))
			.limit(1)
			.for('update');
		return row ?? null;
	}

	async update(id: string, patch: Partial<TProfitSharingPeriodInsert>, tx?: TTx): Promise<TProfitSharingPeriodSelect | null> {
		const [row] = await this.db(tx)
			.update(profitSharingPeriods)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(profitSharingPeriods.id, id), isNull(profitSharingPeriods.deletedAt)))
			.returning();
		return row ?? null;
	}

	async paginate(
		request: TPaginationRequest & { status?: ProfitSharingPeriodStatus },
	): Promise<TPaginationResult<TProfitSharingPeriodSelect>> {
		const where = and(
			isNull(profitSharingPeriods.deletedAt),
			request.status ? eq(profitSharingPeriods.status, request.status) : undefined,
		);
		const [rows, [total]] = await Promise.all([
			this.database
				.select()
				.from(profitSharingPeriods)
				.where(where)
				.orderBy(desc(profitSharingPeriods.periodStart), desc(profitSharingPeriods.createdAt))
				.limit(request.limit)
				.offset((request.page - 1) * request.limit),
			this.database.select({ value: count() }).from(profitSharingPeriods).where(where),
		]);
		return paginationResult(request, total?.value ?? 0, rows);
	}

	async findLatestLive(tx?: TTx): Promise<TProfitSharingPeriodSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(profitSharingPeriods)
			.where(livePeriod)
			.orderBy(desc(profitSharingPeriods.periodStart))
			.limit(1);
		return row ?? null;
	}

	async findPreviousLive(start: string, tx?: TTx): Promise<TProfitSharingPeriodSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(profitSharingPeriods)
			.where(and(livePeriod, lt(profitSharingPeriods.periodEnd, start)))
			.orderBy(desc(profitSharingPeriods.periodEnd))
			.limit(1);
		return row ?? null;
	}

	async hasLiveAfter(end: string, tx?: TTx): Promise<boolean> {
		const [row] = await this.db(tx)
			.select({ id: profitSharingPeriods.id })
			.from(profitSharingPeriods)
			.where(and(livePeriod, gt(profitSharingPeriods.periodStart, end)))
			.limit(1);
		return !!row;
	}

	async sumSharedInYear(year: number): Promise<number> {
		const [row] = await this.database
			.select({ total: sql<string>`coalesce(sum(${profitSharingPeriods.payableAmount}), 0)` })
			.from(profitSharingPeriods)
			.where(
				and(
					isNull(profitSharingPeriods.deletedAt),
					inArray(profitSharingPeriods.status, ['approved', 'paid']),
					gte(profitSharingPeriods.periodStart, `${year}-01-01`),
					lte(profitSharingPeriods.periodStart, `${year}-12-31`),
				),
			);
		return Number(row?.total ?? 0);
	}

	/* -------------------------------------------------------------- lines */

	async insertLines(rows: TNew<TProfitSharingLineInsert>[], tx: TTx): Promise<void> {
		if (rows.length === 0) return;
		const now = new Date();
		await tx.insert(profitSharingLines).values(rows.map((row) => ({ ...row, createdAt: now, updatedAt: now })));
	}

	async softDeleteLines(periodId: string, tx: TTx): Promise<void> {
		const now = new Date();
		await tx
			.update(profitSharingLines)
			.set({ deletedAt: now, updatedAt: now })
			.where(and(eq(profitSharingLines.periodId, periodId), isNull(profitSharingLines.deletedAt)));
	}

	listLines(periodId: string, tx?: TTx): Promise<TProfitSharingLineView[]> {
		return this.db(tx)
			.select({ ...getTableColumns(profitSharingLines), investorName: investors.name, investorCode: investors.code })
			.from(profitSharingLines)
			.innerJoin(investors, eq(investors.id, profitSharingLines.investorId))
			.where(and(eq(profitSharingLines.periodId, periodId), isNull(profitSharingLines.deletedAt)))
			.orderBy(asc(investors.code));
	}

	async findLineById(id: string, tx?: TTx): Promise<TProfitSharingLineSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(profitSharingLines)
			.where(and(eq(profitSharingLines.id, id), isNull(profitSharingLines.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async lockLineById(id: string, tx: TTx): Promise<TProfitSharingLineSelect | null> {
		const [row] = await tx
			.select()
			.from(profitSharingLines)
			.where(and(eq(profitSharingLines.id, id), isNull(profitSharingLines.deletedAt)))
			.limit(1)
			.for('update');
		return row ?? null;
	}

	async updateLine(id: string, patch: Partial<TProfitSharingLineInsert>, tx?: TTx): Promise<TProfitSharingLineSelect | null> {
		const [row] = await this.db(tx)
			.update(profitSharingLines)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(profitSharingLines.id, id), isNull(profitSharingLines.deletedAt)))
			.returning();
		return row ?? null;
	}

	async settleLineStatuses(periodId: string, tx: TTx): Promise<void> {
		const now = new Date();
		const ofPeriod = and(eq(profitSharingLines.periodId, periodId), isNull(profitSharingLines.deletedAt));
		await tx
			.update(profitSharingLines)
			.set({ status: 'pending', updatedAt: now })
			.where(and(ofPeriod, gt(profitSharingLines.payableAmount, 0)));
		await tx
			.update(profitSharingLines)
			.set({ status: 'skipped', updatedAt: now })
			.where(and(ofPeriod, eq(profitSharingLines.payableAmount, 0)));
	}

	async countPendingLines(periodId: string, tx?: TTx): Promise<number> {
		const [row] = await this.db(tx)
			.select({ value: count() })
			.from(profitSharingLines)
			.where(
				and(
					eq(profitSharingLines.periodId, periodId),
					eq(profitSharingLines.status, 'pending'),
					isNull(profitSharingLines.deletedAt),
				),
			);
		return row?.value ?? 0;
	}

	async hasPaidLine(periodId: string, tx?: TTx): Promise<boolean> {
		const [row] = await this.db(tx)
			.select({ id: profitSharingLines.id })
			.from(profitSharingLines)
			.where(
				and(
					eq(profitSharingLines.periodId, periodId),
					eq(profitSharingLines.status, 'paid'),
					isNull(profitSharingLines.deletedAt),
				),
			)
			.limit(1);
		return !!row;
	}

	private lineRowColumns() {
		return {
			...getTableColumns(profitSharingLines),
			investorName: investors.name,
			investorCode: investors.code,
			periodCode: profitSharingPeriods.code,
			periodStart: profitSharingPeriods.periodStart,
			periodEnd: profitSharingPeriods.periodEnd,
			periodStatus: profitSharingPeriods.status,
			publishedAt: profitSharingPeriods.publishedAt,
		};
	}

	async paginateLines(
		request: TPaginationRequest & { investorId?: string; status?: ProfitSharingLineStatus },
	): Promise<TPaginationResult<TProfitShareLineRow>> {
		const where = and(
			isNull(profitSharingLines.deletedAt),
			livePeriod,
			request.investorId ? eq(profitSharingLines.investorId, request.investorId) : undefined,
			request.status ? eq(profitSharingLines.status, request.status) : undefined,
		);
		const [rows, [total]] = await Promise.all([
			this.database
				.select(this.lineRowColumns())
				.from(profitSharingLines)
				.innerJoin(profitSharingPeriods, eq(profitSharingPeriods.id, profitSharingLines.periodId))
				.innerJoin(investors, eq(investors.id, profitSharingLines.investorId))
				.where(where)
				.orderBy(desc(profitSharingPeriods.periodStart), asc(investors.code))
				.limit(request.limit)
				.offset((request.page - 1) * request.limit),
			this.database
				.select({ value: count() })
				.from(profitSharingLines)
				.innerJoin(profitSharingPeriods, eq(profitSharingPeriods.id, profitSharingLines.periodId))
				.where(where),
		]);
		return paginationResult(request, total?.value ?? 0, rows);
	}

	listPayableLines(): Promise<TProfitShareLineRow[]> {
		return this.database
			.select(this.lineRowColumns())
			.from(profitSharingLines)
			.innerJoin(profitSharingPeriods, eq(profitSharingPeriods.id, profitSharingLines.periodId))
			.innerJoin(investors, eq(investors.id, profitSharingLines.investorId))
			.where(
				and(
					isNull(profitSharingLines.deletedAt),
					eq(profitSharingLines.status, 'pending'),
					isNull(profitSharingPeriods.deletedAt),
					eq(profitSharingPeriods.status, 'approved'),
				),
			)
			.orderBy(asc(profitSharingPeriods.periodStart), asc(investors.code));
	}

	/* ------------------------------------------------------------ capital */

	async capitalMovements(until: string, tx?: TTx): Promise<TCapitalMovementRow[]> {
		const rows = await this.db(tx)
			.select({
				investorId: fundTransactions.investorId,
				agreementId: fundTransactions.agreementId,
				direction: fundTransactions.direction,
				amount: fundTransactions.amount,
				date: fundTransactions.effectiveDate,
			})
			.from(fundTransactions)
			.innerJoin(agreements, eq(agreements.id, fundTransactions.agreementId))
			.where(
				and(
					isNull(fundTransactions.deletedAt),
					isNull(agreements.deletedAt),
					eq(agreements.kind, 'capital'),
					lte(fundTransactions.effectiveDate, until),
					or(
						and(eq(fundTransactions.direction, 'in'), eq(fundTransactions.status, 'received')),
						and(eq(fundTransactions.direction, 'out'), eq(fundTransactions.status, 'paid')),
					),
				),
			);
		return rows.map((row) => ({
			investorId: row.investorId,
			agreementId: row.agreementId,
			date: row.date!,
			delta: row.direction === 'in' ? row.amount : -row.amount,
		}));
	}
}
