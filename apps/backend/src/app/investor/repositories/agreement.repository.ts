import { DRIZZLE_TOKEN } from '@di/provider';
import {
	type AgreementKind,
	type AgreementStatus,
	agreements,
	fundTransactions,
	investors,
	loanInstallments,
	type TAgreementInsert,
	type TAgreementSelect,
} from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { and, count, desc, eq, getTableColumns, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { IAgreementRepository, TAgreementRow } from '../contracts/investor.repository.interface';

/** Drizzle implementation of {@link IAgreementRepository} over `investor.agreements`. */
@injectable()
export class AgreementRepository implements IAgreementRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private db(tx?: TTx): BunSQLDatabase | TTx {
		return tx ?? this.database;
	}

	async insert(row: Omit<TAgreementInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>, tx?: TTx): Promise<TAgreementSelect> {
		const now = new Date();
		const [created] = await this.db(tx)
			.insert(agreements)
			.values({ ...row, createdAt: now, updatedAt: now })
			.returning();
		return created!;
	}

	async findById(id: string, tx?: TTx): Promise<TAgreementSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(agreements)
			.where(and(eq(agreements.id, id), isNull(agreements.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async lockById(id: string, tx: TTx): Promise<TAgreementSelect | null> {
		const [row] = await tx
			.select()
			.from(agreements)
			.where(and(eq(agreements.id, id), isNull(agreements.deletedAt)))
			.limit(1)
			.for('update');
		return row ?? null;
	}

	async update(id: string, patch: Partial<TAgreementInsert>, tx?: TTx): Promise<TAgreementSelect | null> {
		const [row] = await this.db(tx)
			.update(agreements)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(agreements.id, id), isNull(agreements.deletedAt)))
			.returning();
		return row ?? null;
	}

	async findCapital(investorId: string, tx?: TTx): Promise<TAgreementSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(agreements)
			.where(
				and(
					eq(agreements.investorId, investorId),
					eq(agreements.kind, 'capital'),
					ne(agreements.status, 'cancelled'),
					isNull(agreements.deletedAt),
				),
			)
			.limit(1);
		return row ?? null;
	}

	async countActiveNonCapital(investorId: string, tx?: TTx): Promise<number> {
		const [row] = await this.db(tx)
			.select({ value: count() })
			.from(agreements)
			.where(
				and(
					eq(agreements.investorId, investorId),
					inArray(agreements.kind, ['loan', 'project_fund']),
					eq(agreements.status, 'active'),
					isNull(agreements.deletedAt),
				),
			);
		return row?.value ?? 0;
	}

	async paginate(
		request: TPaginationRequest & { investorId?: string; kind?: AgreementKind; status?: AgreementStatus },
	): Promise<TPaginationResult<TAgreementRow>> {
		const where = and(
			isNull(agreements.deletedAt),
			request.investorId ? eq(agreements.investorId, request.investorId) : undefined,
			request.kind ? eq(agreements.kind, request.kind) : undefined,
			request.status ? eq(agreements.status, request.status) : undefined,
		);
		const [rows, [total]] = await Promise.all([
			this.database
				.select({ ...getTableColumns(agreements), investorName: investors.name, investorCode: investors.code })
				.from(agreements)
				.innerJoin(investors, eq(investors.id, agreements.investorId))
				.where(where)
				.orderBy(desc(agreements.createdAt))
				.limit(request.limit)
				.offset((request.page - 1) * request.limit),
			this.database.select({ value: count() }).from(agreements).where(where),
		]);
		return paginationResult(request, total?.value ?? 0, rows);
	}

	async receivedTotals(agreementIds: string[]): Promise<Map<string, number>> {
		if (agreementIds.length === 0) return new Map();
		const rows = await this.database
			.select({ agreementId: fundTransactions.agreementId, total: sql<string>`coalesce(sum(${fundTransactions.amount}), 0)` })
			.from(fundTransactions)
			.where(
				and(
					inArray(fundTransactions.agreementId, agreementIds),
					eq(fundTransactions.direction, 'in'),
					eq(fundTransactions.status, 'received'),
					isNull(fundTransactions.deletedAt),
				),
			)
			.groupBy(fundTransactions.agreementId);
		return new Map(rows.map((row) => [row.agreementId, Number(row.total)]));
	}

	async loanOutstanding(agreementIds: string[]): Promise<Map<string, number>> {
		if (agreementIds.length === 0) return new Map();
		const rows = await this.database
			.select({ agreementId: loanInstallments.agreementId, total: sql<string>`coalesce(sum(${loanInstallments.principalAmount}), 0)` })
			.from(loanInstallments)
			.where(
				and(
					inArray(loanInstallments.agreementId, agreementIds),
					eq(loanInstallments.status, 'scheduled'),
					isNull(loanInstallments.deletedAt),
				),
			)
			.groupBy(loanInstallments.agreementId);
		return new Map(rows.map((row) => [row.agreementId, Number(row.total)]));
	}
}
