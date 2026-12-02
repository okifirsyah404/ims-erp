import type {
	InvestorReportStatus,
	ProfitSharingLineStatus,
	ProfitSharingPeriodStatus,
	ProjectFundSettlementStatus,
	TAgreementSelect,
	TInvestorReportInsert,
	TInvestorReportSelect,
	TProfitSharingLineInsert,
	TProfitSharingLineSelect,
	TProfitSharingPeriodInsert,
	TProfitSharingPeriodSelect,
	TProfitSharingSettingsInsert,
	TProfitSharingSettingsSelect,
	TProjectFundSettlementInsert,
	TProjectFundSettlementSelect,
} from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';
import type { TProfitShareLineRow, TProfitSharingLineView } from './profit-sharing.contract';

/**
 * Drizzle access of profit sharing, project-fund settlements and yearly
 * reports (ERP-0254, part B2). Repositories are the only layer that queries
 * `investor.*`.
 */

type TNew<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

export interface IProfitSharingSettingsRepository {
	/** Every live version, newest effective date first. */
	listAll(tx?: TTx): Promise<TProfitSharingSettingsSelect[]>;
	insert(row: TNew<TProfitSharingSettingsInsert>, tx?: TTx): Promise<TProfitSharingSettingsSelect>;
	update(id: string, patch: Partial<TProfitSharingSettingsInsert>, tx?: TTx): Promise<TProfitSharingSettingsSelect | null>;
	softDelete(id: string, tx?: TTx): Promise<void>;
	/** Whether a period (any status) was calculated with the version. */
	isUsed(id: string, tx?: TTx): Promise<boolean>;
}

/** One dated change of a capital investor's balance (received deposit +, paid withdrawal −). */
export type TCapitalMovementRow = { investorId: string; agreementId: string; date: string; delta: number };

export interface IProfitSharingPeriodRepository {
	insert(row: TNew<TProfitSharingPeriodInsert>, tx?: TTx): Promise<TProfitSharingPeriodSelect>;
	findById(id: string, tx?: TTx): Promise<TProfitSharingPeriodSelect | null>;
	lockById(id: string, tx: TTx): Promise<TProfitSharingPeriodSelect | null>;
	update(id: string, patch: Partial<TProfitSharingPeriodInsert>, tx?: TTx): Promise<TProfitSharingPeriodSelect | null>;
	paginate(request: TPaginationRequest & { status?: ProfitSharingPeriodStatus }): Promise<TPaginationResult<TProfitSharingPeriodSelect>>;
	/** The non-cancelled period with the latest start, if any. */
	findLatestLive(tx?: TTx): Promise<TProfitSharingPeriodSelect | null>;
	/** The non-cancelled period ending right before `start` (latest `period_end < start`). */
	findPreviousLive(start: string, tx?: TTx): Promise<TProfitSharingPeriodSelect | null>;
	/** Whether a non-cancelled period starts after `end`. */
	hasLiveAfter(end: string, tx?: TTx): Promise<boolean>;
	/** Σ payable_amount of the approved or paid periods starting in `year`. */
	sumSharedInYear(year: number): Promise<number>;

	insertLines(rows: TNew<TProfitSharingLineInsert>[], tx: TTx): Promise<void>;
	/** Soft-deletes every live line of a period (a draft being recalculated). */
	softDeleteLines(periodId: string, tx: TTx): Promise<void>;
	listLines(periodId: string, tx?: TTx): Promise<TProfitSharingLineView[]>;
	findLineById(id: string, tx?: TTx): Promise<TProfitSharingLineSelect | null>;
	lockLineById(id: string, tx: TTx): Promise<TProfitSharingLineSelect | null>;
	updateLine(id: string, patch: Partial<TProfitSharingLineInsert>, tx?: TTx): Promise<TProfitSharingLineSelect | null>;
	/** On approval: lines with something to pay become `pending`, the others `skipped`. */
	settleLineStatuses(periodId: string, tx: TTx): Promise<void>;
	/** Live lines of the period still `pending`. */
	countPendingLines(periodId: string, tx?: TTx): Promise<number>;
	/** Whether a live line of the period is `paid`. */
	hasPaidLine(periodId: string, tx?: TTx): Promise<boolean>;
	paginateLines(
		request: TPaginationRequest & { investorId?: string; status?: ProfitSharingLineStatus },
	): Promise<TPaginationResult<TProfitShareLineRow>>;
	/** Pending lines of approved periods, oldest period first (Finance's payables). */
	listPayableLines(): Promise<TProfitShareLineRow[]>;
	/**
	 * Capital movements of every capital agreement up to `until` (inclusive):
	 * received deposits by effective date, paid withdrawals by effective date.
	 */
	capitalMovements(until: string, tx?: TTx): Promise<TCapitalMovementRow[]>;
}

/** A settlement with its agreement and investor labels (the project labels come from the project module). */
export type TSettlementRow = TProjectFundSettlementSelect & { agreementCode: string; investorName: string; investorCode: string };

/** An active project fund without a live settlement. */
export type TOpenProjectFund = TAgreementSelect & { investorName: string; investorCode: string };

export interface IProjectFundSettlementRepository {
	insert(row: TNew<TProjectFundSettlementInsert>, tx?: TTx): Promise<TProjectFundSettlementSelect>;
	findById(id: string, tx?: TTx): Promise<TProjectFundSettlementSelect | null>;
	lockById(id: string, tx: TTx): Promise<TProjectFundSettlementSelect | null>;
	update(id: string, patch: Partial<TProjectFundSettlementInsert>, tx?: TTx): Promise<TProjectFundSettlementSelect | null>;
	findRow(id: string, tx?: TTx): Promise<TSettlementRow | null>;
	paginate(
		request: TPaginationRequest & { status?: ProjectFundSettlementStatus; investorId?: string },
	): Promise<TPaginationResult<TSettlementRow>>;
	/** The live (not cancelled) settlement of an agreement. */
	findLiveByAgreement(agreementId: string, tx?: TTx): Promise<TProjectFundSettlementSelect | null>;
	/** Active project funds with no live settlement. */
	listOpenProjectFunds(): Promise<TOpenProjectFund[]>;
	/**
	 * Approved or paid settlements a period records (information only, Q29): already attached to it, or
	 * not attached to any period and approved before `approvedBefore`.
	 */
	listAttachable(periodId: string | null, approvedBefore: Date, tx?: TTx): Promise<TSettlementRow[]>;
	attachToPeriod(ids: string[], periodId: string, tx: TTx): Promise<void>;
	/** Detaches every settlement of a period (its recalculation or cancellation). */
	detachFromPeriod(periodId: string, tx: TTx): Promise<void>;
	listByPeriod(periodId: string): Promise<TSettlementRow[]>;
	/** Approved settlements waiting for Finance, oldest first. */
	listApproved(): Promise<TSettlementRow[]>;
}

export interface IInvestorReportRepository {
	insert(row: TNew<TInvestorReportInsert>, tx?: TTx): Promise<TInvestorReportSelect>;
	findById(id: string, tx?: TTx): Promise<TInvestorReportSelect | null>;
	lockById(id: string, tx: TTx): Promise<TInvestorReportSelect | null>;
	update(id: string, patch: Partial<TInvestorReportInsert>, tx?: TTx): Promise<TInvestorReportSelect | null>;
	paginate(request: TPaginationRequest & { status?: InvestorReportStatus }): Promise<TPaginationResult<TInvestorReportSelect>>;
}
