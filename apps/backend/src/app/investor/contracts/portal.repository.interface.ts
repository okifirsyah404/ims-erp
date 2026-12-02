import type {
	AgreementKind,
	TAgreementSelect,
	TFundTransactionSelect,
	TInvestorReportSelect,
	TLoanInstallmentSelect,
	TProfitSharingLineSelect,
	TProfitSharingPeriodSelect,
	TProjectFundSettlementSelect,
	TrustedDeviceRevokeReason,
	TTrustedDeviceSelect,
	TTrustedDeviceInsert,
} from '@drizzle/schemas/investor.schema';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';

/**
 * Drizzle access of the investor portal (ERP-0254, part B3). Read-only over
 * the tables of B1 and B2 (always scoped to one investor or to what is
 * published), plus the trusted devices this part owns.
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

type TNewDevice = Omit<TTrustedDeviceInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

export interface ITrustedDeviceRepository {
	insert(row: TNewDevice): Promise<TTrustedDeviceSelect>;
	/** The live (not revoked, not expired at `now`) device of the investor holding this token hash. */
	findLiveByHash(investorId: string, tokenHash: string, now: Date): Promise<TTrustedDeviceSelect | null>;
	/** Stamps `last_used_at`. */
	touch(id: string, at: Date): Promise<void>;
	/** Live devices of the investor at `now`, most recently verified first. */
	listLive(investorId: string, now: Date): Promise<TTrustedDeviceSelect[]>;
	/** Revokes one live device of the investor; false when there is none with this id. */
	revoke(investorId: string, id: string, reason: TrustedDeviceRevokeReason): Promise<boolean>;
}
