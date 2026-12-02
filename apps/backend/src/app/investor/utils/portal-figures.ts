/**
 * Figures of the investor portal dashboard (ERP-0254, part B3), as pure
 * functions over one investor's rows.
 *
 * @remarks
 * Definitions (shown to the investor in `investor:cards.*`):
 * - **Total invested**: Σ money received from the investor (capital, loan
 *   principal, project fund), ever.
 * - **Returns**: the investor's profit share of each published period
 *   (`share_amount`, at the period end), loan returns of paid installments
 *   (`return_amount`, at the paid date) and project margin shares of paid
 *   settlements (`share_amount`, at the paid date).
 * - **Return %**: Σ returns ÷ total invested × 100; `null` without money in.
 * - **Change vs last year %**: returns of the year against the year before;
 *   `null` when the year before had none.
 *
 * Money stays integer minor units; only the two percentages are display
 * numbers (two decimals).
 */
import type {
	TAgreementSelect,
	TLoanInstallmentSelect,
	TProfitSharingLineSelect,
	TProfitSharingPeriodSelect,
	TProjectFundSettlementSelect,
} from '@drizzle/schemas/investor.schema';
import { businessDateOf } from '@utils/business-date.util';
import type { TInvestorPosition } from '../contracts/investor.repository.interface';
import type {
	TPortalCards,
	TPortalFund,
	TPortalInstallment,
	TPortalLoanEntry,
	TPortalSettlement,
	TProfitSharingEntry,
	TYearlyPoint,
} from '../contracts/portal.contract';
import type { TPortalFundRow } from '../contracts/portal.repository.interface';

export type TPortalFigureInput = {
	/** Today, Jakarta (`YYYY-MM-DD`): decides `overdue`. */
	today: string;
	funds: TPortalFundRow[];
	agreements: TAgreementSelect[];
	installments: TLoanInstallmentSelect[];
	/** Published periods; anything else is dropped again here. */
	periods: TProfitSharingPeriodSelect[];
	lines: TProfitSharingLineSelect[];
	settlements: TProjectFundSettlementSelect[];
	position: TInvestorPosition;
};

type TReturnKind = 'profitShare' | 'loanReturn' | 'projectShare';
type TReturnEvent = { date: string; kind: TReturnKind; amount: number };

const yearOf = (date: string): number => Number(date.slice(0, 4));
const percent = (value: number): number => Math.round(value * 100) / 100;

/** The business date a fund movement belongs to: effective, else transfer, else the request day. */
export function fundDate(fund: Pick<TPortalFundRow, 'effectiveDate' | 'transferDate' | 'createdAt'>): string {
	return fund.effectiveDate ?? fund.transferDate ?? businessDateOf(fund.createdAt);
}

/** Only what the owner published (approved or paid, `published_at` set) reaches an investor. */
export function isVisiblePeriod(period: Pick<TProfitSharingPeriodSelect, 'publishedAt' | 'status' | 'deletedAt'>): boolean {
	return period.publishedAt !== null && !period.deletedAt && (period.status === 'approved' || period.status === 'paid');
}

/** Settlements past the draft are shown; a draft or cancelled one is not the investor's business yet. */
const isVisibleSettlement = (row: Pick<TProjectFundSettlementSelect, 'status'>) => row.status === 'approved' || row.status === 'paid';

function returnEvents(input: TPortalFigureInput): TReturnEvent[] {
	const lineOf = new Map(input.lines.map((line) => [line.periodId, line]));
	const events: TReturnEvent[] = [];
	for (const period of input.periods.filter(isVisiblePeriod)) {
		const line = lineOf.get(period.id);
		if (line && line.shareAmount > 0) events.push({ date: period.periodEnd, kind: 'profitShare', amount: line.shareAmount });
	}
	for (const row of input.installments) {
		if (row.status === 'paid' && row.paidOn && row.returnAmount > 0) {
			events.push({ date: row.paidOn, kind: 'loanReturn', amount: row.returnAmount });
		}
	}
	for (const row of input.settlements) {
		if (row.status === 'paid' && row.paidOn && row.shareAmount > 0) {
			events.push({ date: row.paidOn, kind: 'projectShare', amount: row.shareAmount });
		}
	}
	return events.sort((a, b) => a.date.localeCompare(b.date));
}

const sum = (events: TReturnEvent[], test: (event: TReturnEvent) => boolean) =>
	events.reduce((total, event) => (test(event) ? total + event.amount : total), 0);

/** Σ money received from the investor, ever. */
export function totalInvested(funds: ReadonlyArray<Pick<TPortalFundRow, 'direction' | 'status' | 'amount'>>): number {
	return funds.reduce((total, fund) => (fund.direction === 'in' && fund.status === 'received' ? total + fund.amount : total), 0);
}

/** The headline cards for `year`. */
export function portalCards(input: TPortalFigureInput, year: number): TPortalCards {
	const events = returnEvents(input);
	const invested = totalInvested(input.funds);
	const returnsOf = (y: number) => sum(events, (event) => yearOf(event.date) === y);
	const thisYear = returnsOf(year);
	const lastYear = returnsOf(year - 1);
	return {
		totalInvested: invested,
		capitalBalance: input.position.capitalBalance,
		loanOutstanding: input.position.loanOutstanding,
		projectFundActive: input.position.projectFundActive,
		profitShareThisYear: sum(events, (event) => event.kind === 'profitShare' && yearOf(event.date) === year),
		profitShareTotal: sum(events, (event) => event.kind === 'profitShare'),
		returnPct: invested > 0 ? percent((sum(events, () => true) / invested) * 100) : null,
		changeVsLastYearPct: lastYear > 0 ? percent(((thisYear - lastYear) / lastYear) * 100) : null,
	};
}

/** One point per year, from the first year with data up to `year`. */
export function yearlyPoints(input: TPortalFigureInput, year: number): TYearlyPoint[] {
	const events = returnEvents(input);
	const dataYears = [...input.funds.map((fund) => yearOf(fundDate(fund))), ...events.map((event) => yearOf(event.date))];
	const first = Math.min(year, ...dataYears);
	const points: TYearlyPoint[] = [];
	for (let y = first; y <= year; y += 1) {
		const inYear = (fund: TPortalFundRow) => yearOf(fundDate(fund)) === y;
		points.push({
			year: y,
			deposits: input.funds.filter((f) => f.direction === 'in' && f.status === 'received' && inYear(f)).reduce((t, f) => t + f.amount, 0),
			withdrawals: input.funds.filter((f) => f.direction === 'out' && f.status === 'paid' && inYear(f)).reduce((t, f) => t + f.amount, 0),
			profitShare: sum(events, (event) => event.kind === 'profitShare' && yearOf(event.date) === y),
			loanReturn: sum(events, (event) => event.kind === 'loanReturn' && yearOf(event.date) === y),
			projectShare: sum(events, (event) => event.kind === 'projectShare' && yearOf(event.date) === y),
		});
	}
	return points;
}

/** Everything returned so far, at each date with a return, up to the end of `year`. */
export function cumulativeReturns(input: TPortalFigureInput, year: number): Array<{ periodEnd: string; cumulativeReturn: number }> {
	const points: Array<{ periodEnd: string; cumulativeReturn: number }> = [];
	let running = 0;
	for (const event of returnEvents(input)) {
		if (yearOf(event.date) > year) break;
		running += event.amount;
		const last = points[points.length - 1];
		if (last && last.periodEnd === event.date) last.cumulativeReturn = running;
		else points.push({ periodEnd: event.date, cumulativeReturn: running });
	}
	return points;
}

/** Published periods starting in `year`, each with the investor's own line (or null). */
export function profitSharingEntries(input: TPortalFigureInput, year: number): TProfitSharingEntry[] {
	const lineOf = new Map(input.lines.map((line) => [line.periodId, line]));
	return input.periods
		.filter((period) => isVisiblePeriod(period) && yearOf(period.periodStart) === year)
		.map((period) => {
			const line = lineOf.get(period.id);
			return {
				periodId: period.id,
				code: period.code,
				periodStart: period.periodStart,
				periodEnd: period.periodEnd,
				status: period.status,
				breakdown: {
					profitBeforeTax: period.profitBeforeTax,
					incomeTax: period.incomeTax,
					profitAfterTax: period.profitAfterTax,
					lossCarriedIn: period.lossCarriedIn,
					projectFundShare: period.projectFundShare,
					reserveBps: period.reserveBps,
					reserveAmount: period.reserveAmount,
					distributableAmount: period.distributableAmount,
					investorShareBps: period.investorShareBps,
					investorPoolAmount: period.investorPoolAmount,
					totalAverageCapital: period.totalAverageCapital,
					cashBalance: period.cashBalance,
					minCashBalance: period.minCashBalance,
					deferredCarriedIn: period.deferredCarriedIn,
					cashCapAmount: period.cashCapAmount,
					payableAmount: period.payableAmount,
					lossCarriedOut: period.lossCarriedOut,
				},
				line: line
					? {
							averageCapital: line.averageCapital,
							shareAmount: line.shareAmount,
							deferredIn: line.deferredIn,
							deferredOut: line.deferredOut,
							payableAmount: line.payableAmount,
							status: line.status,
							paidOn: line.paidOn,
						}
					: null,
			};
		});
}

const shownAgreement = (row: TAgreementSelect) => row.status === 'active' || row.status === 'completed';

/** Active and completed loans with their schedule; `overdue` = scheduled and due before today. */
export function loanEntries(input: TPortalFigureInput): TPortalLoanEntry[] {
	return input.agreements
		.filter((row) => row.kind === 'loan' && shownAgreement(row))
		.map((agreement) => {
			const rows = input.installments
				.filter((row) => row.agreementId === agreement.id)
				.sort((a, b) => a.sequence - b.sequence);
			const installments: TPortalInstallment[] = rows.map((row) => ({
				sequence: row.sequence,
				dueDate: row.dueDate,
				principalAmount: row.principalAmount,
				returnAmount: row.returnAmount,
				totalAmount: row.totalAmount,
				status: row.status,
				paidOn: row.paidOn,
				overdue: row.status === 'scheduled' && row.dueDate < input.today,
			}));
			return {
				agreement: {
					id: agreement.id,
					code: agreement.code,
					status: agreement.status,
					signedOn: agreement.signedOn,
					startsOn: agreement.startsOn,
					principalAmount: agreement.principalAmount ?? 0,
					returnType: agreement.returnType ?? 'percent_per_year',
					returnRateBps: agreement.returnRateBps,
					returnAmount: agreement.returnAmount,
					installmentCount: agreement.installmentCount ?? installments.length,
					firstDueDate: agreement.firstDueDate,
					outstanding: rows.filter((row) => row.status === 'scheduled').reduce((total, row) => total + row.principalAmount, 0),
				},
				installments,
			};
		});
}

/** The visible settlement of each project-fund agreement. */
export function settlementByAgreement(settlements: TProjectFundSettlementSelect[]): Map<string, TPortalSettlement> {
	const map = new Map<string, TPortalSettlement>();
	for (const row of settlements.filter(isVisibleSettlement)) {
		map.set(row.agreementId, {
			id: row.id,
			code: row.code,
			contractValue: row.contractValue,
			projectCost: row.projectCost,
			margin: row.margin,
			marginShareBps: row.marginShareBps,
			shareAmount: row.shareAmount,
			principalAmount: row.principalAmount,
			totalAmount: row.totalAmount,
			status: row.status,
			paidOn: row.paidOn,
		});
	}
	return map;
}

/** Active and completed project-fund agreements. */
export function projectFundAgreements(agreements: TAgreementSelect[]): TAgreementSelect[] {
	return agreements.filter((row) => row.kind === 'project_fund' && shownAgreement(row));
}

/** A fund row as the portal shows it. */
export function toPortalFund(row: TPortalFundRow): TPortalFund {
	return {
		id: row.id,
		code: row.code,
		direction: row.direction,
		source: row.source,
		agreementKind: row.agreementKind,
		amount: row.amount,
		status: row.status,
		transferDate: row.transferDate,
		effectiveDate: row.effectiveDate,
		note: row.note,
		rejectionReason: row.rejectionReason,
		proofDocumentId: row.proofDocumentId,
		createdAt: row.createdAt,
		decidedAt: row.decidedAt,
		cancelledAt: row.cancelledAt,
	};
}

/** Fund movements of `year`, newest first. */
export function historyOf(funds: TPortalFundRow[], year: number): TPortalFund[] {
	return funds
		.filter((fund) => yearOf(fundDate(fund)) === year)
		.sort((a, b) => fundDate(b).localeCompare(fundDate(a)) || b.createdAt.getTime() - a.createdAt.getTime())
		.map(toPortalFund);
}
