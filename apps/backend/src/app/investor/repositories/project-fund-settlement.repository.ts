import { DRIZZLE_TOKEN } from '@di/provider';
import {
	agreements,
	investors,
	type ProjectFundSettlementStatus,
	projectFundSettlements,
	type TProjectFundSettlementInsert,
	type TProjectFundSettlementSelect,
} from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, getTableColumns, inArray, isNull, lt, ne, notExists, or, type SQL } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type {
	IProjectFundSettlementRepository,
	TOpenProjectFund,
	TSettlementRow,
} from '../contracts/profit-sharing.repository.interface';

type TNew<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** Drizzle implementation of {@link IProjectFundSettlementRepository} over `investor.project_fund_settlements`. */
@injectable()
export class ProjectFundSettlementRepository implements IProjectFundSettlementRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private db(tx?: TTx): BunSQLDatabase | TTx {
		return tx ?? this.database;
	}

	async insert(row: TNew<TProjectFundSettlementInsert>, tx?: TTx): Promise<TProjectFundSettlementSelect> {
		const now = new Date();
		const [created] = await this.db(tx)
			.insert(projectFundSettlements)
			.values({ ...row, createdAt: now, updatedAt: now })
			.returning();
		return created!;
	}

	async findById(id: string, tx?: TTx): Promise<TProjectFundSettlementSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(projectFundSettlements)
			.where(and(eq(projectFundSettlements.id, id), isNull(projectFundSettlements.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async lockById(id: string, tx: TTx): Promise<TProjectFundSettlementSelect | null> {
		const [row] = await tx
			.select()
			.from(projectFundSettlements)
			.where(and(eq(projectFundSettlements.id, id), isNull(projectFundSettlements.deletedAt)))
			.limit(1)
			.for('update');
		return row ?? null;
	}

	async update(id: string, patch: Partial<TProjectFundSettlementInsert>, tx?: TTx): Promise<TProjectFundSettlementSelect | null> {
		const [row] = await this.db(tx)
			.update(projectFundSettlements)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(projectFundSettlements.id, id), isNull(projectFundSettlements.deletedAt)))
			.returning();
		return row ?? null;
	}

	private rows(where: SQL | undefined, tx?: TTx) {
		return this.db(tx)
			.select({
				...getTableColumns(projectFundSettlements),
				agreementCode: agreements.code,
				investorName: investors.name,
				investorCode: investors.code,
			})
			.from(projectFundSettlements)
			.innerJoin(agreements, eq(agreements.id, projectFundSettlements.agreementId))
			.innerJoin(investors, eq(investors.id, projectFundSettlements.investorId))
			.where(and(isNull(projectFundSettlements.deletedAt), where));
	}

	async findRow(id: string, tx?: TTx): Promise<TSettlementRow | null> {
		const [row] = await this.rows(eq(projectFundSettlements.id, id), tx).limit(1);
		return row ?? null;
	}

	async paginate(
		request: TPaginationRequest & { status?: ProjectFundSettlementStatus; investorId?: string },
	): Promise<TPaginationResult<TSettlementRow>> {
		const where = and(
			request.status ? eq(projectFundSettlements.status, request.status) : undefined,
			request.investorId ? eq(projectFundSettlements.investorId, request.investorId) : undefined,
		);
		const [rows, [total]] = await Promise.all([
			this.rows(where)
				.orderBy(desc(projectFundSettlements.createdAt))
				.limit(request.limit)
				.offset((request.page - 1) * request.limit),
			this.database
				.select({ value: count() })
				.from(projectFundSettlements)
				.where(and(isNull(projectFundSettlements.deletedAt), where)),
		]);
		return paginationResult(request, total?.value ?? 0, rows);
	}

	async findLiveByAgreement(agreementId: string, tx?: TTx): Promise<TProjectFundSettlementSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(projectFundSettlements)
			.where(
				and(
					eq(projectFundSettlements.agreementId, agreementId),
					ne(projectFundSettlements.status, 'cancelled'),
					isNull(projectFundSettlements.deletedAt),
				),
			)
			.limit(1);
		return row ?? null;
	}

	listOpenProjectFunds(): Promise<TOpenProjectFund[]> {
		return this.database
			.select({ ...getTableColumns(agreements), investorName: investors.name, investorCode: investors.code })
			.from(agreements)
			.innerJoin(investors, eq(investors.id, agreements.investorId))
			.where(
				and(
					isNull(agreements.deletedAt),
					eq(agreements.kind, 'project_fund'),
					eq(agreements.status, 'active'),
					notExists(
						this.database
							.select({ id: projectFundSettlements.id })
							.from(projectFundSettlements)
							.where(
								and(
									eq(projectFundSettlements.agreementId, agreements.id),
									ne(projectFundSettlements.status, 'cancelled'),
									isNull(projectFundSettlements.deletedAt),
								),
							),
					),
				),
			)
			.orderBy(asc(agreements.code));
	}

	listAttachable(periodId: string | null, approvedBefore: Date, tx?: TTx): Promise<TSettlementRow[]> {
		const unattached = and(isNull(projectFundSettlements.periodId), lt(projectFundSettlements.approvedAt, approvedBefore));
		return this.rows(
			and(
				inArray(projectFundSettlements.status, ['approved', 'paid']),
				periodId ? or(eq(projectFundSettlements.periodId, periodId), unattached) : unattached,
			),
			tx,
		).orderBy(asc(projectFundSettlements.approvedAt));
	}

	async attachToPeriod(ids: string[], periodId: string, tx: TTx): Promise<void> {
		if (ids.length === 0) return;
		await tx
			.update(projectFundSettlements)
			.set({ periodId, updatedAt: new Date() })
			.where(inArray(projectFundSettlements.id, ids));
	}

	async detachFromPeriod(periodId: string, tx: TTx): Promise<void> {
		await tx
			.update(projectFundSettlements)
			.set({ periodId: null, updatedAt: new Date() })
			.where(eq(projectFundSettlements.periodId, periodId));
	}

	listByPeriod(periodId: string): Promise<TSettlementRow[]> {
		return this.rows(eq(projectFundSettlements.periodId, periodId)).orderBy(asc(projectFundSettlements.approvedAt));
	}

	listApproved(): Promise<TSettlementRow[]> {
		return this.rows(eq(projectFundSettlements.status, 'approved')).orderBy(asc(projectFundSettlements.approvedAt));
	}
}
