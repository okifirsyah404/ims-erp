import type {
	AgreementKind,
	AgreementStatus,
	FundDirection,
	FundSource,
	FundTransactionStatus,
	InvestorStatus,
	TAgreementInsert,
	TAgreementSelect,
	TFundTransactionInsert,
	TFundTransactionSelect,
	TInvestorInsert,
	TInvestorSelect,
	TLoanInstallmentInsert,
	TLoanInstallmentSelect,
	TrustedDeviceRevokeReason,
} from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';

/**
 * Drizzle access of the investor core (ERP-0254, part B1). Repositories are
 * the only layer that queries `investor.*`; profit sharing (B2) and the
 * portal (B3) add their own repositories for their tables.
 */

type TNew<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** Per-investor money position used by lists, detail and the summary. */
export type TInvestorPosition = {
	investorId: string;
	/** Σ received capital deposits − Σ paid withdrawals. */
	capitalBalance: number;
	/** Σ withdrawals `submitted` or `approved` (reserved, decision 3). */
	pendingWithdrawals: number;
	/** Σ principal of the scheduled installments of active loans. */
	loanOutstanding: number;
	/** Σ received deposits of active project funds. */
	projectFundActive: number;
};

export interface IInvestorRepository {
	insert(row: TNew<TInvestorInsert>, tx?: TTx): Promise<TInvestorSelect>;
	findById(id: string, tx?: TTx): Promise<TInvestorSelect | null>;
	/** Row lock for state changes (deactivate, money movements). */
	lockById(id: string, tx: TTx): Promise<TInvestorSelect | null>;
	/** Live investor holding the email (lower-cased), excluding `exceptId`. */
	findByEmail(email: string, exceptId?: string, tx?: TTx): Promise<TInvestorSelect | null>;
	/** Live investor linked to a portal login. */
	findByUserId(userId: string, tx?: TTx): Promise<TInvestorSelect | null>;
	update(id: string, patch: Partial<TInvestorInsert>, tx?: TTx): Promise<TInvestorSelect | null>;
	paginate(request: TPaginationRequest & { search?: string; status?: InvestorStatus }): Promise<TPaginationResult<TInvestorSelect>>;
	/** Money positions of the given investors, or of every live investor when `ids` is omitted. */
	positions(ids?: string[], tx?: TTx): Promise<TInvestorPosition[]>;
	/** Revokes every live trusted device of the investor (decision 4, IV-9); returns how many. */
	revokeTrustedDevices(investorId: string, reason: TrustedDeviceRevokeReason, tx?: TTx): Promise<number>;
}

export type TAgreementRow = TAgreementSelect & { investorName: string; investorCode: string };

export interface IAgreementRepository {
	insert(row: TNew<TAgreementInsert>, tx?: TTx): Promise<TAgreementSelect>;
	findById(id: string, tx?: TTx): Promise<TAgreementSelect | null>;
	lockById(id: string, tx: TTx): Promise<TAgreementSelect | null>;
	update(id: string, patch: Partial<TAgreementInsert>, tx?: TTx): Promise<TAgreementSelect | null>;
	/** The live, non-cancelled capital agreement of an investor. */
	findCapital(investorId: string, tx?: TTx): Promise<TAgreementSelect | null>;
	/** Count of active loans and project funds of an investor (deactivation guard). */
	countActiveNonCapital(investorId: string, tx?: TTx): Promise<number>;
	paginate(
		request: TPaginationRequest & { investorId?: string; kind?: AgreementKind; status?: AgreementStatus },
	): Promise<TPaginationResult<TAgreementRow>>;
	/** Σ received deposits per agreement. */
	receivedTotals(agreementIds: string[]): Promise<Map<string, number>>;
	/** Σ principal of the scheduled installments per loan agreement. */
	loanOutstanding(agreementIds: string[]): Promise<Map<string, number>>;
}

export type TFundRow = TFundTransactionSelect & {
	investorName: string;
	investorCode: string;
	agreementKind: AgreementKind;
	agreementCode: string;
};

export interface IFundTransactionRepository {
	insert(row: TNew<TFundTransactionInsert>, tx?: TTx): Promise<TFundTransactionSelect>;
	findById(id: string, tx?: TTx): Promise<TFundTransactionSelect | null>;
	lockById(id: string, tx: TTx): Promise<TFundTransactionSelect | null>;
	update(id: string, patch: Partial<TFundTransactionInsert>, tx?: TTx): Promise<TFundTransactionSelect | null>;
	/** One row with its investor and agreement labels. */
	findView(id: string, tx?: TTx): Promise<TFundRow | null>;
	paginate(
		request: TPaginationRequest & {
			investorId?: string;
			status?: FundTransactionStatus;
			direction?: FundDirection;
			source?: FundSource;
		},
	): Promise<TPaginationResult<TFundRow>>;
	/** Count of requests waiting for the owner (`submitted`). */
	countSubmitted(): Promise<number>;
	/** Approved withdrawals waiting for Finance, oldest first. */
	listApprovedWithdrawals(): Promise<TFundRow[]>;
}

export type TInstallmentRow = TLoanInstallmentSelect & {
	investorId: string;
	investorName: string;
	investorCode: string;
	agreementCode: string;
};

export interface ILoanInstallmentRepository {
	insertMany(rows: TNew<TLoanInstallmentInsert>[], tx?: TTx): Promise<void>;
	findById(id: string, tx?: TTx): Promise<TLoanInstallmentSelect | null>;
	lockById(id: string, tx: TTx): Promise<TLoanInstallmentSelect | null>;
	update(id: string, patch: Partial<TLoanInstallmentInsert>, tx?: TTx): Promise<TLoanInstallmentSelect | null>;
	listByAgreement(agreementId: string): Promise<TLoanInstallmentSelect[]>;
	/** Installments of the agreement still `scheduled`. */
	countScheduled(agreementId: string, tx?: TTx): Promise<number>;
	/** Scheduled installments of active loans due between two dates (inclusive), or overdue before `from`. */
	countDue(from: string, to: string): Promise<{ due: number; overdue: number }>;
	/** Scheduled installments of active loans due on or before `until`, with the investor labels. */
	listPayable(until: string): Promise<TInstallmentRow[]>;
	/** Scheduled installments of active loans due in `[from, to]`, for the reminder run. */
	listScheduledBetween(from: string, to: string): Promise<TInstallmentRow[]>;
	markReminded(ids: string[], at: Date): Promise<void>;
}
