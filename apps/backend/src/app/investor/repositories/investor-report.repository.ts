import { DRIZZLE_TOKEN } from '@di/provider';
import {
	type InvestorReportStatus,
	investorReports,
	type TInvestorReportInsert,
	type TInvestorReportSelect,
} from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { and, count, desc, eq, isNull } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { IInvestorReportRepository } from '../contracts/profit-sharing.repository.interface';

type TNew<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** Drizzle implementation of {@link IInvestorReportRepository} over `investor.reports`. */
@injectable()
export class InvestorReportRepository implements IInvestorReportRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private db(tx?: TTx): BunSQLDatabase | TTx {
		return tx ?? this.database;
	}

	async insert(row: TNew<TInvestorReportInsert>, tx?: TTx): Promise<TInvestorReportSelect> {
		const now = new Date();
		const [created] = await this.db(tx)
			.insert(investorReports)
			.values({ ...row, createdAt: now, updatedAt: now })
			.returning();
		return created!;
	}

	async findById(id: string, tx?: TTx): Promise<TInvestorReportSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(investorReports)
			.where(and(eq(investorReports.id, id), isNull(investorReports.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async lockById(id: string, tx: TTx): Promise<TInvestorReportSelect | null> {
		const [row] = await tx
			.select()
			.from(investorReports)
			.where(and(eq(investorReports.id, id), isNull(investorReports.deletedAt)))
			.limit(1)
			.for('update');
		return row ?? null;
	}

	async update(id: string, patch: Partial<TInvestorReportInsert>, tx?: TTx): Promise<TInvestorReportSelect | null> {
		const [row] = await this.db(tx)
			.update(investorReports)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(investorReports.id, id), isNull(investorReports.deletedAt)))
			.returning();
		return row ?? null;
	}

	async paginate(request: TPaginationRequest & { status?: InvestorReportStatus }): Promise<TPaginationResult<TInvestorReportSelect>> {
		const where = and(isNull(investorReports.deletedAt), request.status ? eq(investorReports.status, request.status) : undefined);
		const [rows, [total]] = await Promise.all([
			this.database
				.select()
				.from(investorReports)
				.where(where)
				.orderBy(desc(investorReports.periodYear), desc(investorReports.createdAt))
				.limit(request.limit)
				.offset((request.page - 1) * request.limit),
			this.database.select({ value: count() }).from(investorReports).where(where),
		]);
		return paginationResult(request, total?.value ?? 0, rows);
	}
}
