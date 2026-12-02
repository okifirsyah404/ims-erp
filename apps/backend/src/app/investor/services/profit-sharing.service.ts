import { EXPORTED_CASH_POSITION_SERVICE_TOKEN, EXPORTED_PROFIT_SERVICE_TOKEN, INVESTOR_LEDGER_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { ExportedCashPositionService } from '@app/finance/services/exported-cash-position.service';
import type { ExportedProfitService } from '@app/finance/services/exported-profit.service';
import type { InvestorLedgerService } from '@app/finance/services/investor-ledger.service';
import { PAYMENT_SERVICE_TOKEN } from '@app/payment/constants/di';
import type { IPaymentService } from '@app/payment/contracts/payment.service.interface';
import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import type { TProfitSharingPeriodSelect, TProfitSharingSettingsSelect } from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { AuditWriter } from '@shared/audit';
import { businessDateOf, endOfBusinessDate } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import {
	INVESTOR_AUDIT_WRITER_TOKEN,
	INVESTOR_NUMBERING_SERVICE_TOKEN,
	INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY_TOKEN,
	INVESTOR_PROFIT_SHARING_SETTINGS_REPOSITORY_TOKEN,
	INVESTOR_SETTLEMENT_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TInvestorActor } from '../contracts/investor-actor';
import type { TInvestorPayoutBody } from '../contracts/investor.contract';
import type {
	TAvailablePeriod,
	TLineListQuery,
	TPeriodListQuery,
	TProfitShareLineRow,
	TProfitSharingPeriodDetail,
} from '../contracts/profit-sharing.contract';
import type {
	IProfitSharingPeriodRepository,
	IProfitSharingSettingsRepository,
	IProjectFundSettlementRepository,
} from '../contracts/profit-sharing.repository.interface';
import {
	ProfitSharingLineError,
	ProfitSharingMonthsNotLockedError,
	ProfitSharingNotFoundError,
	ProfitSharingPeriodError,
} from '../errors/profit-sharing.errors';
import { averageDailyCapital, calculateProfitSharing, type TCapitalMovement, type TProfitSharingResult } from '../utils/profit-sharing-calculation';
import { addDays, FREQUENCY_MONTHS, monthsOf, periodContaining } from '../utils/profit-sharing-calendar';
import { toSettlementViews } from '../utils/settlement-view';
import type { InvestorNumberingService } from './investor-numbering.service';
import { versionAt } from './profit-sharing-settings.service';

const actorOf = (actor: TInvestorActor) => ({ userId: actor.userId, email: actor.email, ip: actor.ip, userAgent: actor.userAgent });

/** How many upcoming periods the "available" list shows at most. */
const AVAILABLE_LIMIT = 12;

/** One period to calculate: its bounds and the settings version in effect at its start. */
type TPeriodPlan = { start: string; end: string; version: TProfitSharingSettingsSelect };

/**
 * Profit-sharing periods (ERP-0254, G6–G12, decision 7): calculate,
 * recalculate, approve, publish, cancel, and Finance's payment of the lines.
 *
 * @remarks
 * - Periods follow the calendar of the settings version in effect at their
 *   start and are calculated in order, each only when every month of it is
 *   `locked` in finance (`ExportedProfitService.closedPeriodProfit`), so the
 *   figures never move afterwards. The previous period must be approved (its
 *   loss and deferred amounts carry in).
 * - The calculation itself is {@link calculateProfitSharing}; the average
 *   daily capital comes from the received/paid capital fund rows by their
 *   effective dates (decision 5); the cash is the cash/bank ledger balance at
 *   the period end (`ExportedCashPositionService`). Approved or paid
 *   project-fund settlements approved by the period end and not attached to
 *   an earlier period are attached (`period_id`) and summed into
 *   `project_fund_share` for information only: their accrual already lowered
 *   the profit after tax, so they are not deducted again (owner decision Q29).
 * - A draft may be recalculated; approval freezes it, posts the accrual
 *   (Dr profit distribution / Cr profit share payable, for the payable
 *   amount) and marks each line `pending` or `skipped` (nothing to pay).
 *   Cancelling reverses that accrual and is refused once a line is paid or a
 *   later period exists.
 * - Finance pays each pending line through `PaymentService.payNow`
 *   (allocation `investor_profit_share`); the period is `paid` when no line is
 *   pending any more (stamped by `ExportedInvestorPayableService`).
 */
@injectable()
export class ProfitSharingService {
	constructor(
		@inject(INVESTOR_PROFIT_SHARING_SETTINGS_REPOSITORY_TOKEN) private readonly settings: Pick<IProfitSharingSettingsRepository, 'listAll'>,
		@inject(INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY_TOKEN) private readonly periods: IProfitSharingPeriodRepository,
		@inject(INVESTOR_SETTLEMENT_REPOSITORY_TOKEN)
		private readonly settlements: Pick<IProjectFundSettlementRepository, 'listAttachable' | 'attachToPeriod' | 'detachFromPeriod' | 'listByPeriod'>,
		@inject(INVESTOR_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<InvestorNumberingService, 'next'>,
		@inject(EXPORTED_PROFIT_SERVICE_TOKEN) private readonly profit: Pick<ExportedProfitService, 'closedPeriodProfit' | 'monthLockState'>,
		@inject(EXPORTED_CASH_POSITION_SERVICE_TOKEN) private readonly cash: Pick<ExportedCashPositionService, 'cashBankLedgerBalanceAt'>,
		@inject(INVESTOR_LEDGER_SERVICE_TOKEN) private readonly ledger: Pick<InvestorLedgerService, 'postAccrual' | 'reverse'>,
		@inject(PAYMENT_SERVICE_TOKEN) private readonly payments: Pick<IPaymentService, 'payNow'>,
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN) private readonly projects: Pick<ProjectLookupService, 'getProject'>,
		@inject(INVESTOR_AUDIT_WRITER_TOKEN) private readonly audit: Pick<AuditWriter, 'recordInTx'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
	) {}

	/* ---------------------------------------------------------------- reads */

	list(query: TPeriodListQuery): Promise<TPaginationResult<TProfitSharingPeriodSelect>> {
		return this.periods.paginate(query);
	}

	async detail(id: string): Promise<TProfitSharingPeriodDetail> {
		const period = await this.periods.findById(id);
		if (!period) throw new ProfitSharingNotFoundError('period');
		const [lines, settlements] = await Promise.all([this.periods.listLines(id), this.settlements.listByPeriod(id)]);
		return { ...period, lines, settlements: await toSettlementViews(settlements, this.projects) };
	}

	/** Lines of every live period, newest first (an investor's "profit share" tab passes `investorId`). */
	lines(query: TLineListQuery): Promise<TPaginationResult<TProfitShareLineRow>> {
		return this.periods.paginateLines(query);
	}

	/**
	 * The periods still to calculate, in order, up to the one containing
	 * today, with the lock state of each month. Only the first can be
	 * calculated, once its months are locked and the previous period is approved.
	 */
	async available(organizationId: string, today: string = businessDateOf()): Promise<TAvailablePeriod[]> {
		const versions = await this.settings.listAll();
		const latest = await this.periods.findLatestLive();
		const result: TAvailablePeriod[] = [];
		let cursor = this.firstCursor(versions, latest);
		while (cursor && cursor <= today && result.length < AVAILABLE_LIMIT) {
			const plan = this.plan(versions, cursor);
			if (!plan) break;
			const months = await Promise.all(
				monthsOf(plan.start, plan.end).map(async (month) => ({
					month: month.key,
					locked: (await this.profit.monthLockState(organizationId, month.year, month.month)) === 'locked',
				})),
			);
			result.push({
				periodStart: plan.start,
				periodEnd: plan.end,
				frequency: plan.version.frequency,
				months,
				computable: result.length === 0 && latest?.status !== 'draft' && months.every((month) => month.locked),
			});
			cursor = addDays(plan.end, 1);
		}
		return result;
	}

	/* ------------------------------------------------------------ calculate */

	/** Calculates the next period as a draft with every breakdown step and its lines. */
	async calculate(actor: TInvestorActor, periodStart: string): Promise<TProfitSharingPeriodDetail> {
		const period = await this.transactions.run(async (tx) => {
			const versions = await this.settings.listAll(tx);
			const latest = await this.periods.findLatestLive(tx);
			if (latest?.status === 'draft') throw new ProfitSharingPeriodError('previousDraft');
			const cursor = this.firstCursor(versions, latest);
			if (!cursor) throw new ProfitSharingPeriodError('noSettings');
			if (periodStart !== cursor) throw new ProfitSharingPeriodError(periodStart < cursor ? 'exists' : 'notNext');
			const plan = this.plan(versions, cursor);
			if (!plan) throw new ProfitSharingPeriodError('noSettings');
			const { result, settlementIds } = await this.compute(tx, actor.organizationId, plan, null);
			const created = await this.periods.insert(
				{
					code: await this.numbering.next('profit_sharing_period', { date: noonOf(plan.end), tx }),
					settingsId: plan.version.id,
					frequency: plan.version.frequency,
					periodStart: plan.start,
					periodEnd: plan.end,
					investorShareBps: plan.version.investorShareBps,
					reserveBps: plan.version.reserveBps,
					minCashBalance: plan.version.minCashBalance,
					...periodFields(result),
					status: 'draft',
					calculatedAt: new Date(),
					createdBy: actor.userId,
				},
				tx,
			);
			await this.saveLines(tx, created.id, result);
			await this.settlements.attachToPeriod(settlementIds, created.id, tx);
			await this.record(actor, 'profit_sharing_period.calculated', created, tx, summaryOf(result));
			return created;
		});
		return this.detail(period.id);
	}

	/** Recalculates a draft (the figures, lines and attached settlements are replaced). */
	async recalculate(actor: TInvestorActor, id: string): Promise<TProfitSharingPeriodDetail> {
		await this.transactions.run(async (tx) => {
			const current = await this.periods.lockById(id, tx);
			if (!current) throw new ProfitSharingNotFoundError('period');
			if (current.status !== 'draft') throw new ProfitSharingPeriodError('notDraft');
			const versions = await this.settings.listAll(tx);
			const version = versions.find((row) => row.id === current.settingsId) ?? versionAt(versions, current.periodStart);
			if (!version) throw new ProfitSharingPeriodError('noSettings');
			const plan = { start: current.periodStart, end: current.periodEnd, version };
			const { result, settlementIds } = await this.compute(tx, actor.organizationId, plan, current.id);
			await this.periods.softDeleteLines(current.id, tx);
			await this.saveLines(tx, current.id, result);
			await this.settlements.detachFromPeriod(current.id, tx);
			await this.settlements.attachToPeriod(settlementIds, current.id, tx);
			const updated =
				(await this.periods.update(
					current.id,
					{
						settingsId: version.id,
						investorShareBps: version.investorShareBps,
						reserveBps: version.reserveBps,
						minCashBalance: version.minCashBalance,
						...periodFields(result),
						calculatedAt: new Date(),
					},
					tx,
				)) ?? current;
			await this.record(actor, 'profit_sharing_period.calculated', updated, tx, { ...summaryOf(result), recalculated: true });
		});
		return this.detail(id);
	}

	/* ------------------------------------------------------------- decisions */

	/** Freezes a draft: the accrual of the payable amount, lines `pending`/`skipped`. */
	async approve(actor: TInvestorActor, id: string, today: string = businessDateOf()): Promise<TProfitSharingPeriodDetail> {
		await this.transactions.run(async (tx) => {
			const current = await this.periods.lockById(id, tx);
			if (!current) throw new ProfitSharingNotFoundError('period');
			if (current.status !== 'draft') throw new ProfitSharingPeriodError('notDraft');
			const journalEntryId =
				current.payableAmount > 0
					? await this.ledger.postAccrual(tx, {
							organizationId: actor.organizationId,
							actorUserId: actor.userId,
							eventType: 'investor.profit_share_approved',
							debitRole: 'profit_distribution',
							creditRole: 'profit_share_payable',
							amount: current.payableAmount,
							entryDate: today,
							sourceType: 'profit_sharing_period',
							sourceId: current.id,
							description: `Bagi hasil investor ${current.code} (${current.periodStart} s.d. ${current.periodEnd})`,
						})
					: null;
			await this.periods.settleLineStatuses(current.id, tx);
			const approved =
				(await this.periods.update(current.id, { status: 'approved', approvedBy: actor.userId, approvedAt: new Date(), journalEntryId }, tx)) ??
				current;
			const meta = { payableAmount: current.payableAmount, journalEntryId };
			await this.record(actor, 'profit_sharing_period.approved', approved, tx, current.createdBy === actor.userId ? AuditWriter.selfApproved(meta) : meta);
		});
		return this.detail(id);
	}

	/** Shows an approved or paid period to the investors in their portal (idempotent). */
	async publish(actor: TInvestorActor, id: string): Promise<TProfitSharingPeriodDetail> {
		await this.transactions.run(async (tx) => {
			const current = await this.periods.lockById(id, tx);
			if (!current) throw new ProfitSharingNotFoundError('period');
			if (current.status !== 'approved' && current.status !== 'paid') throw new ProfitSharingPeriodError('notApproved');
			if (current.publishedAt) return;
			const published = (await this.periods.update(current.id, { publishedAt: new Date() }, tx)) ?? current;
			await this.record(actor, 'profit_sharing_period.published', published, tx, { payableAmount: current.payableAmount });
		});
		return this.detail(id);
	}

	/**
	 * Cancels a draft or an approved period with no paid line and no later
	 * period: the accrual is reversed and the attached settlements are released
	 * for the period that will be calculated again.
	 */
	async cancel(actor: TInvestorActor, id: string, reason: string): Promise<TProfitSharingPeriodDetail> {
		await this.transactions.run(async (tx) => {
			const current = await this.periods.lockById(id, tx);
			if (!current) throw new ProfitSharingNotFoundError('period');
			if (current.status === 'cancelled') throw new ProfitSharingPeriodError('cancelled');
			if (current.status === 'paid' || (await this.periods.hasPaidLine(current.id, tx))) throw new ProfitSharingPeriodError('paidLine');
			if (await this.periods.hasLiveAfter(current.periodEnd, tx)) throw new ProfitSharingPeriodError('laterPeriod');
			if (current.journalEntryId) {
				await this.ledger.reverse(tx, actor.organizationId, current.journalEntryId, actor.userId, reason);
			}
			await this.settlements.detachFromPeriod(current.id, tx);
			const cancelled =
				(await this.periods.update(current.id, { status: 'cancelled', cancelledAt: new Date(), cancelReason: reason }, tx)) ?? current;
			await this.record(actor, 'profit_sharing_period.cancelled', cancelled, tx, {
				reason,
				previousStatus: current.status,
				reversedJournalEntryId: current.journalEntryId,
			});
		});
		return this.detail(id);
	}

	/* -------------------------------------------------------------- payment */

	/** Finance pays one pending line in full (allocation `investor_profit_share`). */
	async payLine(actor: TInvestorActor, lineId: string, body: TInvestorPayoutBody): Promise<TProfitShareLineRow> {
		const periodId = await this.transactions.run(async (tx) => {
			const line = await this.periods.lockLineById(lineId, tx);
			if (!line) throw new ProfitSharingNotFoundError('line');
			const period = await this.periods.findById(line.periodId, tx);
			if (!period || period.status !== 'approved' || line.status !== 'pending') throw new ProfitSharingLineError();
			const payment = await this.payments.payNow(
				{ organizationId: actor.organizationId, actorUserId: actor.userId },
				{
					paymentType: 'disbursement',
					counterpartyType: 'investor',
					counterpartyId: line.investorId,
					amount: line.payableAmount,
					paymentMethod: body.paymentMethod,
					paymentDate: body.paymentDate,
					cashBankAccountId: body.cashBankAccountId,
					referenceNumber: body.referenceNumber,
					notes: `Bagi hasil investor ${period.code}`,
				},
				[{ payableType: 'investor_profit_share', payableId: line.id, amount: line.payableAmount }],
				tx,
			);
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'profit_sharing_line.paid',
					targetType: 'profit_sharing_line',
					targetId: line.id,
					organizationId: actor.organizationId,
					meta: {
						periodCode: period.code,
						investorId: line.investorId,
						payableAmount: line.payableAmount,
						paymentId: payment.id,
						paymentCode: payment.code,
					},
				},
				tx,
			);
			return period.id;
		});
		const row = await this.lineRowOf(periodId, lineId);
		if (!row) throw new ProfitSharingNotFoundError('line');
		return row;
	}

	/* ------------------------------------------------------------- internals */

	private async lineRowOf(periodId: string, lineId: string): Promise<TProfitShareLineRow | null> {
		const [period, lines] = await Promise.all([this.periods.findById(periodId), this.periods.listLines(periodId)]);
		const line = lines.find((item) => item.id === lineId);
		if (!period || !line) return null;
		return {
			...line,
			periodCode: period.code,
			periodStart: period.periodStart,
			periodEnd: period.periodEnd,
			periodStatus: period.status,
			publishedAt: period.publishedAt,
		};
	}

	/** Start of the next period to calculate: the day after the latest live period, or the first settings version. */
	private firstCursor(versions: readonly TProfitSharingSettingsSelect[], latest: TProfitSharingPeriodSelect | null): string | null {
		if (latest) return addDays(latest.periodEnd, 1);
		let first: string | null = null;
		for (const version of versions) if (!first || version.effectiveFrom < first) first = version.effectiveFrom;
		return first;
	}

	/**
	 * The period starting at `start`: the calendar period of the version in
	 * effect then, cut short before a later version takes effect (never the
	 * case with aligned effective dates, kept as a guard).
	 */
	private plan(versions: readonly TProfitSharingSettingsSelect[], start: string): TPeriodPlan | null {
		const version = versionAt(versions, start);
		if (!version) return null;
		let { end } = periodContaining(start, FREQUENCY_MONTHS[version.frequency]);
		for (const other of versions) {
			if (other.effectiveFrom > start && other.effectiveFrom <= end) end = addDays(other.effectiveFrom, -1);
		}
		return { start, end, version };
	}

	/** Gathers the inputs of a period (locked months, carry-ins, settlements, capital, cash) and runs the calculation. */
	private async compute(
		tx: TTx,
		organizationId: string,
		plan: TPeriodPlan,
		periodId: string | null,
	): Promise<{ result: TProfitSharingResult; settlementIds: string[] }> {
		const months = monthsOf(plan.start, plan.end);
		const states = await Promise.all(months.map((month) => this.profit.monthLockState(organizationId, month.year, month.month)));
		const notLocked = months.filter((_, index) => states[index] !== 'locked').map((month) => month.key);
		if (notLocked.length > 0) throw new ProfitSharingMonthsNotLockedError(notLocked);
		let profitBeforeTax = 0;
		let incomeTax = 0;
		let profitAfterTax = 0;
		for (const month of months) {
			const profit = await this.profit.closedPeriodProfit(organizationId, month.year, month.month);
			profitBeforeTax += profit.profitBeforeTax;
			incomeTax += profit.incomeTaxExpense;
			profitAfterTax += profit.profitAfterTax;
		}

		const previous = await this.periods.findPreviousLive(plan.start, tx);
		const previousLines = previous ? await this.periods.listLines(previous.id, tx) : [];
		const deferred = new Map(previousLines.filter((line) => line.deferredOut > 0).map((line) => [line.investorId, line]));

		const settlements = await this.settlements.listAttachable(periodId, new Date(endOfBusinessDate(plan.end) + 1), tx);
		const projectFundShare = settlements.reduce((sum, row) => sum + row.shareAmount, 0);

		const movements = new Map<string, { agreementId: string; rows: TCapitalMovement[] }>();
		for (const row of await this.periods.capitalMovements(plan.end, tx)) {
			const entry = movements.get(row.investorId) ?? { agreementId: row.agreementId, rows: [] };
			entry.rows.push({ date: row.date, delta: row.delta });
			movements.set(row.investorId, entry);
		}
		const investorIds = [...new Set([...movements.keys(), ...deferred.keys()])].sort();
		const investors = investorIds.map((investorId) => {
			const capital = movements.get(investorId);
			return {
				investorId,
				agreementId: capital?.agreementId ?? deferred.get(investorId)!.agreementId,
				averageCapital: capital ? averageDailyCapital(capital.rows, plan.start, plan.end) : 0,
				deferredIn: deferred.get(investorId)?.deferredOut ?? 0,
			};
		});

		const result = calculateProfitSharing({
			profitBeforeTax,
			incomeTax,
			profitAfterTax,
			lossCarriedIn: previous?.lossCarriedOut ?? 0,
			projectFundShare,
			reserveBps: plan.version.reserveBps,
			investorShareBps: plan.version.investorShareBps,
			minCashBalance: plan.version.minCashBalance,
			cashBalance: await this.cash.cashBankLedgerBalanceAt(organizationId, plan.end),
			investors,
		});
		return { result, settlementIds: settlements.map((row) => row.id) };
	}

	private saveLines(tx: TTx, periodId: string, result: TProfitSharingResult): Promise<void> {
		return this.periods.insertLines(
			result.lines.map((line) => ({ periodId, ...line, status: 'pending' as const })),
			tx,
		);
	}

	private record(
		actor: TInvestorActor,
		action: 'profit_sharing_period.calculated' | 'profit_sharing_period.approved' | 'profit_sharing_period.published' | 'profit_sharing_period.cancelled',
		period: TProfitSharingPeriodSelect,
		tx: TTx,
		meta: Record<string, unknown>,
	): Promise<void> {
		return this.audit.recordInTx(
			{
				actor: actorOf(actor),
				action,
				targetType: 'profit_sharing_period',
				targetId: period.id,
				organizationId: actor.organizationId,
				meta: { code: period.code, periodStart: period.periodStart, periodEnd: period.periodEnd, ...meta },
			},
			tx,
		);
	}
}

/** The period columns of a calculation result. */
function periodFields(result: TProfitSharingResult) {
	const { lines: _lines, ...fields } = result;
	return fields;
}

/** What the audit trail keeps of a calculation. */
function summaryOf(result: TProfitSharingResult): Record<string, unknown> {
	return {
		profitAfterTax: result.profitAfterTax,
		investorPoolAmount: result.investorPoolAmount,
		cashCapAmount: result.cashCapAmount,
		payableAmount: result.payableAmount,
		lossCarriedOut: result.lossCarriedOut,
		lines: result.lines.length,
	};
}

/** Noon Jakarta of a business date (numbering period). */
function noonOf(businessDate: string): Date {
	return new Date(`${businessDate}T12:00:00+07:00`);
}
