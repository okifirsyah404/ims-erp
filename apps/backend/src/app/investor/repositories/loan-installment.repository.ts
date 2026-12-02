import { DRIZZLE_TOKEN } from '@di/provider';
import {
	agreements,
	investors,
	loanInstallments,
	type TLoanInstallmentInsert,
	type TLoanInstallmentSelect,
} from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import { and, asc, count, eq, getTableColumns, gte, inArray, isNull, lt, lte, type SQL } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { ILoanInstallmentRepository, TInstallmentRow } from '../contracts/investor.repository.interface';

/** Drizzle implementation of {@link ILoanInstallmentRepository} over `investor.loan_installments`. */
@injectable()
export class LoanInstallmentRepository implements ILoanInstallmentRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private db(tx?: TTx): BunSQLDatabase | TTx {
		return tx ?? this.database;
	}

	/** Scheduled installments of active loans, with the investor labels. */
	private scheduledOfActiveLoans(where: SQL | undefined) {
		return this.database
			.select({
				...getTableColumns(loanInstallments),
				investorId: investors.id,
				investorName: investors.name,
				investorCode: investors.code,
				agreementCode: agreements.code,
			})
			.from(loanInstallments)
			.innerJoin(agreements, eq(agreements.id, loanInstallments.agreementId))
			.innerJoin(investors, eq(investors.id, agreements.investorId))
			.where(
				and(
					isNull(loanInstallments.deletedAt),
					eq(loanInstallments.status, 'scheduled'),
					eq(agreements.kind, 'loan'),
					eq(agreements.status, 'active'),
					where,
				),
			)
			.orderBy(asc(loanInstallments.dueDate), asc(loanInstallments.sequence));
	}

	async insertMany(rows: Omit<TLoanInstallmentInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>[], tx?: TTx): Promise<void> {
		if (rows.length === 0) return;
		const now = new Date();
		await this.db(tx)
			.insert(loanInstallments)
			.values(rows.map((row) => ({ ...row, createdAt: now, updatedAt: now })));
	}

	async findById(id: string, tx?: TTx): Promise<TLoanInstallmentSelect | null> {
		const [row] = await this.db(tx)
			.select()
			.from(loanInstallments)
			.where(and(eq(loanInstallments.id, id), isNull(loanInstallments.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async lockById(id: string, tx: TTx): Promise<TLoanInstallmentSelect | null> {
		const [row] = await tx
			.select()
			.from(loanInstallments)
			.where(and(eq(loanInstallments.id, id), isNull(loanInstallments.deletedAt)))
			.limit(1)
			.for('update');
		return row ?? null;
	}

	async update(id: string, patch: Partial<TLoanInstallmentInsert>, tx?: TTx): Promise<TLoanInstallmentSelect | null> {
		const [row] = await this.db(tx)
			.update(loanInstallments)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(loanInstallments.id, id), isNull(loanInstallments.deletedAt)))
			.returning();
		return row ?? null;
	}

	async listByAgreement(agreementId: string): Promise<TLoanInstallmentSelect[]> {
		return this.database
			.select()
			.from(loanInstallments)
			.where(and(eq(loanInstallments.agreementId, agreementId), isNull(loanInstallments.deletedAt)))
			.orderBy(asc(loanInstallments.sequence));
	}

	async countScheduled(agreementId: string, tx?: TTx): Promise<number> {
		const [row] = await this.db(tx)
			.select({ value: count() })
			.from(loanInstallments)
			.where(
				and(
					eq(loanInstallments.agreementId, agreementId),
					eq(loanInstallments.status, 'scheduled'),
					isNull(loanInstallments.deletedAt),
				),
			);
		return row?.value ?? 0;
	}

	async countDue(from: string, to: string): Promise<{ due: number; overdue: number }> {
		const base = and(
			isNull(loanInstallments.deletedAt),
			eq(loanInstallments.status, 'scheduled'),
			eq(agreements.kind, 'loan'),
			eq(agreements.status, 'active'),
		);
		const [[due], [overdue]] = await Promise.all([
			this.database
				.select({ value: count() })
				.from(loanInstallments)
				.innerJoin(agreements, eq(agreements.id, loanInstallments.agreementId))
				.where(and(base, gte(loanInstallments.dueDate, from), lte(loanInstallments.dueDate, to))),
			this.database
				.select({ value: count() })
				.from(loanInstallments)
				.innerJoin(agreements, eq(agreements.id, loanInstallments.agreementId))
				.where(and(base, lt(loanInstallments.dueDate, from))),
		]);
		return { due: due?.value ?? 0, overdue: overdue?.value ?? 0 };
	}

	async listPayable(until: string): Promise<TInstallmentRow[]> {
		return this.scheduledOfActiveLoans(lte(loanInstallments.dueDate, until));
	}

	async listScheduledBetween(from: string, to: string): Promise<TInstallmentRow[]> {
		return this.scheduledOfActiveLoans(and(gte(loanInstallments.dueDate, from), lte(loanInstallments.dueDate, to)));
	}

	async markReminded(ids: string[], at: Date): Promise<void> {
		if (ids.length === 0) return;
		await this.database
			.update(loanInstallments)
			.set({ reminderSentAt: at, updatedAt: at })
			.where(inArray(loanInstallments.id, ids));
	}
}
