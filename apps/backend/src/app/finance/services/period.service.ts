import type { TAccountingPeriodSelect } from '@drizzle/schemas/finance.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { inject, injectable } from 'tsyringe';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { DRIZZLE_TOKEN } from '@di/provider';
import type { AuditWriter } from '@shared/audit';
import { ACCOUNTING_PERIOD_REPOSITORY_TOKEN, JOURNAL_REPOSITORY_TOKEN, ACCOUNT_BALANCE_REPOSITORY_TOKEN, FINANCE_AUDIT_WRITER_TOKEN, DEFERRED_REVENUE_REPOSITORY_TOKEN } from '../constants/di';
import type { IDeferredRevenueRepository } from '../contracts/deferred-revenue.repository.interface';
import {
	DeferredRevenuePendingError,
	PeriodLockBlockedError,
	PeriodNotFoundError,
	PeriodReopenReasonRequiredError,
	PeriodTransitionError,
} from '../errors/ledger.errors';
import type {
	IAccountingPeriodRepository,
	TPeriodPaginationRequest,
} from '../contracts/accounting-period.repository.interface';
import type { IJournalRepository } from '../contracts/journal.repository.interface';
import type { IAccountBalanceRepository } from '../contracts/account-balance.repository.interface';

export type TPeriodTransitionContext = {
	organizationId: string;
	actorUserId: string;
	/** Reason stored in the audit log; required (5+ characters) for a reopen. */
	reason?: string | null;
};

/** Shortest accepted reopen reason, after trimming (M09-4). */
export const REOPEN_REASON_MIN_LENGTH = 5;

/** Allowed period transitions. `→ open` is owner-only (guard level, RO4). */
const PERIOD_TRANSITIONS: Record<string, readonly string[]> = {
	open: ['closed'],
	closed: ['locked', 'open'],
	locked: ['open'],
};

/**
 * Accounting-period application service (M09 F2).
 *
 * @remarks
 * A period is one calendar month, created lazily (the first posting into a
 * month may create it, or it is created explicitly here). Closing computes
 * the `account_balances` snapshot (finance plan D7: balances are a
 * period-close snapshot, never incrementally maintained) and then flips the
 * status. Reopening is allowed from `closed` and `locked` (the route guard
 * restricts it to the owner), needs a reason, and writes its audit row in
 * the same transaction as the status change (M09-4).
 */
@injectable()
export class PeriodService {
	constructor(
		/** M09-4: the reopen and its audit row share one transaction. */
		@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase,
		@inject(ACCOUNTING_PERIOD_REPOSITORY_TOKEN) private readonly periods: IAccountingPeriodRepository,
		@inject(JOURNAL_REPOSITORY_TOKEN) private readonly journal: IJournalRepository,
		@inject(ACCOUNT_BALANCE_REPOSITORY_TOKEN) private readonly balances: IAccountBalanceRepository,
		@inject(FINANCE_AUDIT_WRITER_TOKEN) private readonly audit?: AuditWriter,
		@inject(DEFERRED_REVENUE_REPOSITORY_TOKEN)
		private readonly deferredRevenue?: Pick<IDeferredRevenueRepository, 'countPending'>,
	) {}

	/** Fetches one page of the tenant's accounting periods. */
	async listPeriods(
		request: TPeriodPaginationRequest,
	): Promise<TPaginationResult<TAccountingPeriodSelect>> {
		return this.periods.paginate(request);
	}

	async getPeriod(
		organizationId: string,
		id: string,
	): Promise<TAccountingPeriodSelect> {
		const row = await this.periods.findPeriodById(organizationId, id);
		if (!row) throw new PeriodNotFoundError();
		return row;
	}

	/** Explicitly creates (or returns the existing) period for a month. */
	async ensurePeriod(
		organizationId: string,
		year: number,
		month: number,
	): Promise<TAccountingPeriodSelect> {
		const existing = await this.periods.findPeriodByMonth(
			organizationId,
			year,
			month,
		);
		if (existing) return existing;

		const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
		const endDate = new Date(Date.UTC(year, month, 0))
			.toISOString()
			.slice(0, 10);
		return this.periods.insertPeriod({
			organizationId,
			code: `${year}-${String(month).padStart(2, '0')}`,
			periodYear: year,
			periodMonth: month,
			startDate,
			endDate,
			status: 'open',
		});
	}

	/**
	 * Moves a period through `open → closed → locked` and back.
	 *
	 * @remarks Closing to `closed` writes the per-account balance snapshot
	 * first (D7). Moving back to `open` is owner-only at the route guard and
	 * handled by {@link PeriodService.reopen} (reason + audit in one tx).
	 */
	async transition(
		organizationId: string,
		periodId: string,
		to: 'closed' | 'locked' | 'open',
		ctx: TPeriodTransitionContext,
	): Promise<TAccountingPeriodSelect> {
		const period = await this.periods.findPeriodById(organizationId, periodId);
		if (!period) throw new PeriodNotFoundError();

		const allowed = PERIOD_TRANSITIONS[period.status] ?? [];
		if (!allowed.includes(to)) throw new PeriodTransitionError();

		if (to === 'open') return this.reopen(organizationId, period, ctx);

		const now = new Date();
		let updated: TAccountingPeriodSelect;

		if (to === 'closed') {
			await this.snapshotBalances(organizationId, period);
			updated =
				(await this.periods.updatePeriodStatus(organizationId, period.id, {
					status: 'closed',
					closedBy: ctx.actorUserId,
					closedAt: now,
				})) ?? period;
		} else {
			// Hard-close gate (ERP-0130): manual journals still in draft,
			// submitted or approved must be posted or voided first.
			const pending = await this.journal.countUnpostedInPeriod(organizationId, period.id);
			if (pending > 0) throw new PeriodLockBlockedError(pending);
			// ERP-0135 (grill Q52): deferred revenue amortised through the period.
			const deferred = this.deferredRevenue
				? await this.deferredRevenue.countPending(organizationId, period.code, period.endDate)
				: 0;
			if (deferred > 0) throw new DeferredRevenuePendingError(deferred);
			updated =
				(await this.periods.updatePeriodStatus(organizationId, period.id, {
					status: 'locked',
				})) ?? period;
		}

		await this.audit?.record({
			actor: { userId: ctx.actorUserId },
			action: to === 'closed' ? 'accounting_period.closed' : 'accounting_period.locked',
			targetType: 'accounting_period',
			targetId: period.id,
			organizationId,
			meta: { code: period.code, from: period.status, to, reason: ctx.reason ?? null },
		});
		return updated;
	}

	/**
	 * Moves a `closed` or `locked` period back to `open` (M09-4, RO4).
	 *
	 * @remarks
	 * The route guard already limits this to `accounting_period:reopen`
	 * (owner only). The reason is mandatory, and the status change and the
	 * `accounting_period.reopened` audit row are written in one transaction:
	 * a failed audit write rolls the reopen back.
	 *
	 * @throws {@link PeriodReopenReasonRequiredError} When the reason is
	 * shorter than {@link REOPEN_REASON_MIN_LENGTH} characters
	 */
	private async reopen(
		organizationId: string,
		period: TAccountingPeriodSelect,
		ctx: TPeriodTransitionContext,
	): Promise<TAccountingPeriodSelect> {
		const reason = ctx.reason?.trim() ?? '';
		if (reason.length < REOPEN_REASON_MIN_LENGTH) {
			throw new PeriodReopenReasonRequiredError();
		}
		const audit = this.audit;
		if (!audit) {
			// A reopen must never happen unaudited; this is a wiring defect.
			throw new Error('Finance audit writer is not registered');
		}
		const from = period.status;
		return this.database.transaction(async (tx) => {
			const updated =
				(await this.periods.updatePeriodStatus(
					organizationId,
					period.id,
					{ status: 'open', reopenedBy: ctx.actorUserId, reopenedAt: new Date() },
					tx,
				)) ?? period;
			await audit.recordInTx(
				{
					actor: { userId: ctx.actorUserId },
					action: 'accounting_period.reopened',
					targetType: 'accounting_period',
					targetId: period.id,
					organizationId,
					meta: { code: period.code, from, to: 'open', reason },
				},
				tx,
			);
			return updated;
		});
	}

	/**
	 * Writes the `account_balances` snapshot for every account touched by
	 * posted entries in the period (finance plan D7 — computed from
	 * `journal_lines` at close time, never maintained incrementally).
	 */
	private async snapshotBalances(
		organizationId: string,
		period: TAccountingPeriodSelect,
	): Promise<void> {
		const totals = await this.journal.accountTotalsForPeriod(
			organizationId,
			period.id,
		);
		const calculatedAt = new Date();
		for (const total of totals) {
			await this.balances.upsertAccountBalance({
				organizationId,
				accountId: total.accountId,
				accountingPeriodId: period.id,
				balanceDate: period.endDate,
				debitTotal: Number(total.debit),
				creditTotal: Number(total.credit),
				closingBalance: Number(total.debit) - Number(total.credit),
				currencyCode: 'IDR',
				calculatedAt,
			});
		}
	}
}
