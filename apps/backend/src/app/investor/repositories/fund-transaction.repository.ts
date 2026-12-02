import { DRIZZLE_TOKEN } from '@di/provider';
import {
	agreements,
	type FundDirection,
	type FundSource,
	type FundTransactionStatus,
	fundTransactions,
	investors,
	type TFundTransactionInsert,
	type TFundTransactionSelect,
} from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, getTableColumns, isNull, type SQL } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { IFundTransactionRepository, TFundRow } from '../contracts/investor.repository.interface';

/** Drizzle implementation of {@link IFundTransactionRepository} over `investor.fund_transactions`. */
@injectable()
export class FundTransactionRepository implements IFundTransactionRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private db(tx?: TTx): BunSQLDatabase | TTx {
		return tx ?? this.database;
	}

	/** The row with its investor and agreement labels. */
	private viewQuery(db: BunSQLDatabase | TTx, where: SQL | undefined) {
		return db
			.select({
				...getTableColumns(fundTransactions),
				investorName: investors.name,
				investorCode: investors.code,
				agreementKind: agreements.kind,
				agreementCode: agreements.code,
			})
			.from(fundTransactions)
			.innerJoin(investors, eq(investors.id, fundTransactions.investorId))
			.innerJoin(agreements, eq(agreements.id, fundTransactions.agreementId))
			.where(and(isNull(fundTransactions.deletedAt), where));
	}

	async insert(
		row: Omit<TFundTransactionInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
		tx?: TTx,
	): Promise<TFundTransactionSelect> {
		const now = new Date();
		const [created] = await this.db(tx)
			.insert(fundTransactions)
			.values({ ...row, createdAt: now, updatedAt: now })
			.returning();
		return created!;
	}

	async findById(id: string, tx?: TTx): Promise<TFundTransactionSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(fundTransactions)
			.where(and(eq(fundTransactions.id, id), isNull(fundTransactions.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async lockById(id: string, tx: TTx): Promise<TFundTransactionSelect | null> {
		const [row] = await tx
			.select()
			.from(fundTransactions)
			.where(and(eq(fundTransactions.id, id), isNull(fundTransactions.deletedAt)))
			.limit(1)
			.for('update');
		return row ?? null;
	}

	async update(id: string, patch: Partial<TFundTransactionInsert>, tx?: TTx): Promise<TFundTransactionSelect | null> {
		const [row] = await this.db(tx)
			.update(fundTransactions)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(fundTransactions.id, id), isNull(fundTransactions.deletedAt)))
			.returning();
		return row ?? null;
	}

	async findView(id: string, tx?: TTx): Promise<TFundRow | null> {
		const [row] = await this.viewQuery(this.db(tx), eq(fundTransactions.id, id)).limit(1);
		return (row as TFundRow | undefined) ?? null;
	}

	async paginate(
		request: TPaginationRequest & {
			investorId?: string;
			status?: FundTransactionStatus;
			direction?: FundDirection;
			source?: FundSource;
		},
	): Promise<TPaginationResult<TFundRow>> {
		const filters = and(
			request.investorId ? eq(fundTransactions.investorId, request.investorId) : undefined,
			request.status ? eq(fundTransactions.status, request.status) : undefined,
			request.direction ? eq(fundTransactions.direction, request.direction) : undefined,
			request.source ? eq(fundTransactions.source, request.source) : undefined,
		);
		const [rows, [total]] = await Promise.all([
			this.viewQuery(this.database, filters)
				.orderBy(desc(fundTransactions.createdAt))
				.limit(request.limit)
				.offset((request.page - 1) * request.limit),
			this.database
				.select({ value: count() })
				.from(fundTransactions)
				.where(and(isNull(fundTransactions.deletedAt), filters)),
		]);
		return paginationResult(request, total?.value ?? 0, rows as TFundRow[]);
	}

	async countSubmitted(): Promise<number> {
		const [row] = await this.database
			.select({ value: count() })
			.from(fundTransactions)
			.where(and(eq(fundTransactions.status, 'submitted'), isNull(fundTransactions.deletedAt)));
		return row?.value ?? 0;
	}

	async listApprovedWithdrawals(): Promise<TFundRow[]> {
		const rows = await this.viewQuery(
			this.database,
			and(eq(fundTransactions.direction, 'out'), eq(fundTransactions.status, 'approved')),
		).orderBy(asc(fundTransactions.decidedAt));
		return rows as TFundRow[];
	}
}
