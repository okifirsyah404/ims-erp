import { DRIZZLE_TOKEN } from '@di/provider';
import {
	agreements,
	fundTransactions,
	investors,
	loanInstallments,
	type InvestorStatus,
	type TInvestorInsert,
	type TInvestorSelect,
	type TrustedDeviceRevokeReason,
	trustedDevices,
} from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { and, count, desc, eq, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { IInvestorRepository, TInvestorPosition } from '../contracts/investor.repository.interface';

/** `sum(...)` of a bigint column as a JS number (Postgres returns numeric text). */
const toNumber = (value: unknown): number => (value == null ? 0 : Number(value));

/** Drizzle implementation of {@link IInvestorRepository} over `investor.investors`. */
@injectable()
export class InvestorRepository implements IInvestorRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private db(tx?: TTx): BunSQLDatabase | TTx {
		return tx ?? this.database;
	}

	async insert(row: Omit<TInvestorInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>, tx?: TTx): Promise<TInvestorSelect> {
		const now = new Date();
		const [created] = await this.db(tx)
			.insert(investors)
			.values({ ...row, createdAt: now, updatedAt: now })
			.returning();
		return created!;
	}

	async findById(id: string, tx?: TTx): Promise<TInvestorSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(investors)
			.where(and(eq(investors.id, id), isNull(investors.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async lockById(id: string, tx: TTx): Promise<TInvestorSelect | null> {
		const [row] = await tx
			.select()
			.from(investors)
			.where(and(eq(investors.id, id), isNull(investors.deletedAt)))
			.limit(1)
			.for('update');
		return row ?? null;
	}

	async findByEmail(email: string, exceptId?: string, tx?: TTx): Promise<TInvestorSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(investors)
			.where(
				and(
					eq(investors.email, email.toLowerCase()),
					isNull(investors.deletedAt),
					exceptId ? ne(investors.id, exceptId) : undefined,
				),
			)
			.limit(1);
		return row ?? null;
	}

	async findByUserId(userId: string, tx?: TTx): Promise<TInvestorSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(investors)
			.where(and(eq(investors.userId, userId), isNull(investors.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async update(id: string, patch: Partial<TInvestorInsert>, tx?: TTx): Promise<TInvestorSelect | null> {
		const [row] = await this.db(tx)
			.update(investors)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(investors.id, id), isNull(investors.deletedAt)))
			.returning();
		return row ?? null;
	}

	async paginate(
		request: TPaginationRequest & { search?: string; status?: InvestorStatus },
	): Promise<TPaginationResult<TInvestorSelect>> {
		const term = request.search?.trim();
		const where = and(
			isNull(investors.deletedAt),
			request.status ? eq(investors.status, request.status) : undefined,
			term
				? or(ilike(investors.name, `%${term}%`), ilike(investors.code, `%${term}%`), ilike(investors.email, `%${term}%`))
				: undefined,
		);
		const [rows, [total]] = await Promise.all([
			this.database
				.select()
				.from(investors)
				.where(where)
				.orderBy(desc(investors.createdAt))
				.limit(request.limit)
				.offset((request.page - 1) * request.limit),
			this.database.select({ value: count() }).from(investors).where(where),
		]);
		return paginationResult(request, total?.value ?? 0, rows);
	}

	async positions(ids?: string[], tx?: TTx): Promise<TInvestorPosition[]> {
		if (ids && ids.length === 0) return [];
		const db = this.db(tx);
		const fundScope = ids ? inArray(fundTransactions.investorId, ids) : undefined;
		const [capital, projectFunds, loans] = await Promise.all([
			db
				.select({
					investorId: fundTransactions.investorId,
					balance: sql<string>`coalesce(sum(case when ${fundTransactions.direction} = 'in' and ${fundTransactions.status} = 'received' then ${fundTransactions.amount} when ${fundTransactions.direction} = 'out' and ${fundTransactions.status} = 'paid' then -${fundTransactions.amount} else 0 end), 0)`,
					pending: sql<string>`coalesce(sum(case when ${fundTransactions.direction} = 'out' and ${fundTransactions.status} in ('submitted', 'approved') then ${fundTransactions.amount} else 0 end), 0)`,
				})
				.from(fundTransactions)
				.innerJoin(agreements, eq(agreements.id, fundTransactions.agreementId))
				.where(and(isNull(fundTransactions.deletedAt), eq(agreements.kind, 'capital'), fundScope))
				.groupBy(fundTransactions.investorId),
			db
				.select({
					investorId: fundTransactions.investorId,
					total: sql<string>`coalesce(sum(${fundTransactions.amount}), 0)`,
				})
				.from(fundTransactions)
				.innerJoin(agreements, eq(agreements.id, fundTransactions.agreementId))
				.where(
					and(
						isNull(fundTransactions.deletedAt),
						eq(agreements.kind, 'project_fund'),
						eq(agreements.status, 'active'),
						eq(fundTransactions.direction, 'in'),
						eq(fundTransactions.status, 'received'),
						fundScope,
					),
				)
				.groupBy(fundTransactions.investorId),
			db
				.select({
					investorId: agreements.investorId,
					total: sql<string>`coalesce(sum(${loanInstallments.principalAmount}), 0)`,
				})
				.from(loanInstallments)
				.innerJoin(agreements, eq(agreements.id, loanInstallments.agreementId))
				.where(
					and(
						isNull(loanInstallments.deletedAt),
						eq(loanInstallments.status, 'scheduled'),
						eq(agreements.kind, 'loan'),
						eq(agreements.status, 'active'),
						ids ? inArray(agreements.investorId, ids) : undefined,
					),
				)
				.groupBy(agreements.investorId),
		]);
		const positions = new Map<string, TInvestorPosition>();
		const of = (investorId: string) => {
			let position = positions.get(investorId);
			if (!position) {
				position = { investorId, capitalBalance: 0, pendingWithdrawals: 0, loanOutstanding: 0, projectFundActive: 0 };
				positions.set(investorId, position);
			}
			return position;
		};
		for (const id of ids ?? []) of(id);
		for (const row of capital) {
			const position = of(row.investorId);
			position.capitalBalance = toNumber(row.balance);
			position.pendingWithdrawals = toNumber(row.pending);
		}
		for (const row of projectFunds) of(row.investorId).projectFundActive = toNumber(row.total);
		for (const row of loans) of(row.investorId).loanOutstanding = toNumber(row.total);
		return [...positions.values()];
	}

	async revokeTrustedDevices(investorId: string, reason: TrustedDeviceRevokeReason, tx?: TTx): Promise<number> {
		const now = new Date();
		const rows = await this.db(tx)
			.update(trustedDevices)
			.set({ revokedAt: now, revokeReason: reason, updatedAt: now })
			.where(
				and(
					eq(trustedDevices.investorId, investorId),
					isNull(trustedDevices.revokedAt),
					isNull(trustedDevices.deletedAt),
				),
			)
			.returning({ id: trustedDevices.id });
		return rows.length;
	}
}
