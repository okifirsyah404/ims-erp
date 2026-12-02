import { DRIZZLE_TOKEN } from '@di/provider';
import {
	agreements,
	fundTransactions,
	investorReports,
	loanInstallments,
	profitSharingLines,
	profitSharingPeriods,
	projectFundSettlements,
	type TAgreementSelect,
	type TInvestorReportSelect,
	type TLoanInstallmentSelect,
	type TProfitSharingLineSelect,
	type TProfitSharingPeriodSelect,
	type TProjectFundSettlementSelect,
} from '@drizzle/schemas/investor.schema';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, getTableColumns, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { IInvestorPortalRepository, TPortalFundRow } from '../contracts/portal.repository.interface';

/**
 * Drizzle implementation of {@link IInvestorPortalRepository}: the investor
 * portal's reads (ERP-0254, B3). Every query is scoped to one investor or to
 * what the owner published; B2 owns the writes of the profit-sharing tables.
 */
@injectable()
export class InvestorPortalRepository implements IInvestorPortalRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private fundSelect() {
		return this.database
			.select({ ...getTableColumns(fundTransactions), agreementKind: agreements.kind })
			.from(fundTransactions)
			.innerJoin(agreements, eq(agreements.id, fundTransactions.agreementId));
	}

	private fundScope(investorId: string) {
		return and(eq(fundTransactions.investorId, investorId), isNull(fundTransactions.deletedAt));
	}

	listFunds(investorId: string): Promise<TPortalFundRow[]> {
		return this.fundSelect().where(this.fundScope(investorId)).orderBy(asc(fundTransactions.createdAt));
	}

	async paginateFunds(request: TPaginationRequest & { investorId: string }): Promise<TPaginationResult<TPortalFundRow>> {
		const where = this.fundScope(request.investorId);
		const [rows, [total]] = await Promise.all([
			this.fundSelect()
				.where(where)
				.orderBy(desc(fundTransactions.createdAt))
				.limit(request.limit)
				.offset((request.page - 1) * request.limit),
			this.database.select({ value: count() }).from(fundTransactions).where(where),
		]);
		return paginationResult(request, total?.value ?? 0, rows);
	}

	listAgreements(investorId: string): Promise<TAgreementSelect[]> {
		return this.database
			.select()
			.from(agreements)
			.where(and(eq(agreements.investorId, investorId), isNull(agreements.deletedAt)))
			.orderBy(asc(agreements.startsOn), asc(agreements.code));
	}

	async listInstallments(agreementIds: string[]): Promise<TLoanInstallmentSelect[]> {
		if (agreementIds.length === 0) return [];
		return this.database
			.select()
			.from(loanInstallments)
			.where(and(inArray(loanInstallments.agreementId, agreementIds), isNull(loanInstallments.deletedAt)))
			.orderBy(asc(loanInstallments.agreementId), asc(loanInstallments.sequence));
	}

	listPublishedPeriods(): Promise<TProfitSharingPeriodSelect[]> {
		return this.database
			.select()
			.from(profitSharingPeriods)
			.where(
				and(
					isNull(profitSharingPeriods.deletedAt),
					isNotNull(profitSharingPeriods.publishedAt),
					inArray(profitSharingPeriods.status, ['approved', 'paid']),
				),
			)
			.orderBy(asc(profitSharingPeriods.periodStart));
	}

	async listLines(investorId: string, periodIds: string[]): Promise<TProfitSharingLineSelect[]> {
		if (periodIds.length === 0) return [];
		return this.database
			.select()
			.from(profitSharingLines)
			.where(
				and(
					eq(profitSharingLines.investorId, investorId),
					inArray(profitSharingLines.periodId, periodIds),
					isNull(profitSharingLines.deletedAt),
				),
			);
	}

	listSettlements(investorId: string): Promise<TProjectFundSettlementSelect[]> {
		return this.database
			.select()
			.from(projectFundSettlements)
			.where(
				and(
					eq(projectFundSettlements.investorId, investorId),
					inArray(projectFundSettlements.status, ['approved', 'paid']),
					isNull(projectFundSettlements.deletedAt),
				),
			)
			.orderBy(asc(projectFundSettlements.createdAt));
	}

	listPublishedReports(year?: number): Promise<TInvestorReportSelect[]> {
		return this.database
			.select()
			.from(investorReports)
			.where(
				and(
					eq(investorReports.status, 'published'),
					isNotNull(investorReports.publishedAt),
					isNull(investorReports.deletedAt),
					year === undefined ? undefined : eq(investorReports.periodYear, year),
				),
			)
			.orderBy(desc(investorReports.periodYear), desc(investorReports.publishedAt));
	}
}
