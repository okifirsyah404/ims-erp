import type {
	AgreementKind,
	TAgreementSelect,
	TFundTransactionSelect,
	TInvestorReportSelect,
	TLoanInstallmentSelect,
	TProfitSharingLineSelect,
	TProfitSharingPeriodSelect,
	TProjectFundSettlementSelect,
} from '@drizzle/schemas/investor.schema';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';

/**
 * Drizzle access of the investor portal (ERP-0254, part B3). Read-only over
 * the tables of B1 and B2 (always scoped to one investor or to what is
 * published).
 */

/** A fund movement with the kind of its agreement. */
export type TPortalFundRow = TFundTransactionSelect & { agreementKind: AgreementKind };

export interface IInvestorPortalRepository {
	/** Every live fund movement of the investor, oldest first. */
	listFunds(investorId: string): Promise<TPortalFundRow[]>;
	/** One page of the investor's fund movements, newest first. */
	paginateFunds(request: TPaginationRequest & { investorId: string }): Promise<TPaginationResult<TPortalFundRow>>;
	/** Every live agreement of the investor. */
	listAgreements(investorId: string): Promise<TAgreementSelect[]>;
	/** Installments of the given loan agreements, by agreement and sequence. */
	listInstallments(agreementIds: string[]): Promise<TLoanInstallmentSelect[]>;
	/** Periods the owner published (`published_at` set, approved or paid), oldest first. */
	listPublishedPeriods(): Promise<TProfitSharingPeriodSelect[]>;
	/** The investor's lines of the given periods. */
	listLines(investorId: string, periodIds: string[]): Promise<TProfitSharingLineSelect[]>;
	/** The investor's settlements past the draft (approved or paid). */
	listSettlements(investorId: string): Promise<TProjectFundSettlementSelect[]>;
	/** Published reports (status `published`), newest year first; one year when given. */
	listPublishedReports(year?: number): Promise<TInvestorReportSelect[]>;
}
