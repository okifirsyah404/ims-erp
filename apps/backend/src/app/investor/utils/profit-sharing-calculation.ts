import { allocate, percentOf } from '@ims-erp/common/money';
import { daysInclusive } from './profit-sharing-calendar';

/**
 * The profit-sharing calculation of one period (ERP-0254, G6–G12), pure.
 *
 * @remarks
 * Every amount is integer IDR minor units; every split goes through
 * `allocate` so the parts add up exactly to the whole.
 *
 * 1. base = profit after tax − loss carried in (G12); a negative base is
 *    carried out as a loss and nothing is shared. The project-fund share
 *    (G13) is **not** deducted here: its approval accrual (Dr project-fund
 *    share expense) already lowered the profit after tax (owner decision
 *    Q29). It is kept on the period for information only.
 * 2. reserve = base × reserve %; distributable = base − reserve.
 * 3. pool = distributable × investor share %, split over the investors by
 *    their average daily capital (G7). No capital in the period: no pool.
 * 4. Each investor is also owed what the previous period deferred to them.
 *    The cash cap (G8–G10) keeps the cash at the end of the period at least
 *    the minimum balance: payable = min(owed, max(0, cash − minimum)); the
 *    rest is deferred to the next period, split over the lines by what each
 *    is owed.
 */

/** A dated change of one investor's capital (+ received deposit, − paid withdrawal). */
export type TCapitalMovement = { date: string; delta: number };

/**
 * Average daily capital over `[start, end]` (G7, decision 5): a deposit
 * counts from its effective date, a withdrawal reduces from its effective
 * (paid) date. The capital-days are summed exactly (BigInt) and divided by
 * the number of days, rounded half-even to the sen; never negative.
 */
export function averageDailyCapital(movements: readonly TCapitalMovement[], start: string, end: string): number {
	const days = BigInt(daysInclusive(start, end));
	let opening = 0n;
	const inside: TCapitalMovement[] = [];
	for (const movement of movements) {
		if (movement.date < start) opening += BigInt(movement.delta);
		else if (movement.date <= end) inside.push(movement);
	}
	inside.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
	let balance = opening;
	let cursor = start;
	let capitalDays = 0n;
	for (const movement of inside) {
		if (movement.date > cursor) {
			capitalDays += balance * BigInt(daysInclusive(cursor, movement.date) - 1);
			cursor = movement.date;
		}
		balance += BigInt(movement.delta);
	}
	capitalDays += balance * BigInt(daysInclusive(cursor, end));
	if (capitalDays <= 0n) return 0;
	const quotient = capitalDays / days;
	const twice = (capitalDays % days) * 2n;
	const rounded = twice > days || (twice === days && quotient % 2n === 1n) ? quotient + 1n : quotient;
	return Number(rounded);
}

export type TProfitSharingInput = {
	profitBeforeTax: number;
	incomeTax: number;
	profitAfterTax: number;
	lossCarriedIn: number;
	/** Information only: already included in the profit after tax (Q29), never deducted. */
	projectFundShare: number;
	reserveBps: number;
	investorShareBps: number;
	minCashBalance: number;
	cashBalance: number;
	/** Capital investors of the period, with what the previous period deferred to them. */
	investors: ReadonlyArray<{ investorId: string; agreementId: string; averageCapital: number; deferredIn: number }>;
};

export type TProfitSharingLineResult = {
	investorId: string;
	agreementId: string;
	averageCapital: number;
	shareAmount: number;
	deferredIn: number;
	deferredOut: number;
	payableAmount: number;
};

export type TProfitSharingResult = {
	profitBeforeTax: number;
	incomeTax: number;
	profitAfterTax: number;
	lossCarriedIn: number;
	/** Information only (Q29): settlement shares approved in the period, already in the profit after tax. */
	projectFundShare: number;
	reserveAmount: number;
	distributableAmount: number;
	investorPoolAmount: number;
	totalAverageCapital: number;
	cashBalance: number;
	deferredCarriedIn: number;
	cashCapAmount: number;
	payableAmount: number;
	lossCarriedOut: number;
	lines: TProfitSharingLineResult[];
};

/** Runs the G6–G12 steps; see the module remarks. Lines keep the input order. */
export function calculateProfitSharing(input: TProfitSharingInput): TProfitSharingResult {
	// Q29: the project-fund share is already inside the profit after tax.
	const base = input.profitAfterTax - input.lossCarriedIn;
	const lossCarriedOut = base < 0 ? -base : 0;
	const shared = Math.max(0, base);
	const reserveAmount = percentOf(shared, input.reserveBps);
	const distributableAmount = shared - reserveAmount;
	const candidates = input.investors.filter((row) => row.averageCapital > 0 || row.deferredIn > 0);
	const totalAverageCapital = candidates.reduce((sum, row) => sum + row.averageCapital, 0);
	// Nobody held capital in the period: there is no one to share a pool with.
	const investorPoolAmount = totalAverageCapital > 0 ? percentOf(distributableAmount, input.investorShareBps) : 0;
	const shares = allocate(
		investorPoolAmount,
		candidates.map((row) => row.averageCapital),
	);
	const deferredCarriedIn = candidates.reduce((sum, row) => sum + row.deferredIn, 0);
	const owed = investorPoolAmount + deferredCarriedIn;
	const spareCash = Math.max(0, input.cashBalance - input.minCashBalance);
	const cashCapAmount = Math.min(owed, Math.max(0, owed - spareCash));
	const owedPerLine = candidates.map((row, index) => shares[index]! + row.deferredIn);
	const deferredOut = allocate(cashCapAmount, owedPerLine);
	const lines = candidates.map((row, index) => ({
		investorId: row.investorId,
		agreementId: row.agreementId,
		averageCapital: row.averageCapital,
		shareAmount: shares[index]!,
		deferredIn: row.deferredIn,
		deferredOut: deferredOut[index]!,
		payableAmount: owedPerLine[index]! - deferredOut[index]!,
	}));
	return {
		profitBeforeTax: input.profitBeforeTax,
		incomeTax: input.incomeTax,
		profitAfterTax: input.profitAfterTax,
		lossCarriedIn: input.lossCarriedIn,
		projectFundShare: input.projectFundShare,
		reserveAmount,
		distributableAmount,
		investorPoolAmount,
		totalAverageCapital,
		cashBalance: input.cashBalance,
		deferredCarriedIn,
		cashCapAmount,
		payableAmount: owed - cashCapAmount,
		lossCarriedOut,
		lines,
	};
}
