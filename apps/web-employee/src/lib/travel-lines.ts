import { businessDate } from '@/lib/date';
import type { TTravelLimits, TTravelLineInput } from '@/lib/finance-portal-api';
import { rupiahToMinor } from '@/lib/format';
import {
	checkTravelLimits,
	NIGHTS_MAX,
	NIGHTS_MIN,
	receiptProblem,
	receiptRequired,
	TRAVEL_LINES_MAX,
	TRAVEL_REASON_MIN_LENGTH,
	type TTravelCategory,
	type TTravelLimitVerdict,
	type TTravelTransportKind,
} from '@/lib/travel-limits';

/**
 * The portal's travel-line drafts (M09-19): what the employee types, the
 * limit verdicts, whether the form is ready and the payload sent. Pure; the
 * form component renders them.
 */
/** One line as the employee types it; `amount` is typed rupiah. */
export type TTravelLineDraft = {
	key: number;
	expenseDate: string;
	travelCategory: TTravelCategory;
	transportKind: TTravelTransportKind;
	nights: string;
	description: string;
	amount: string;
	overLimitReason: string;
	receipt: File | null;
};

let nextKey = 0;

/** A fresh line dated today (Jakarta); transport is what field staff file most. */
export function newTravelLine(): TTravelLineDraft {
	nextKey += 1;
	return {
		key: nextKey,
		expenseDate: businessDate(),
		travelCategory: 'transport',
		transportKind: 'fuel',
		nights: '',
		description: '',
		amount: '',
		overLimitReason: '',
		receipt: null,
	};
}

const amountOf = (line: TTravelLineDraft) => rupiahToMinor(line.amount);
const nightsOf = (line: TTravelLineDraft) => {
	if (line.travelCategory !== 'accommodation') return null;
	const nights = Number(line.nights);
	return Number.isInteger(nights) && nights > 0 ? nights : null;
};

/** The limit verdict of every line (BP-4), as the server will compute it. */
export function travelVerdicts(lines: readonly TTravelLineDraft[], limits: TTravelLimits | undefined): TTravelLimitVerdict[] {
	return checkTravelLimits(
		lines.map((line) => {
			const amount = amountOf(line);
			return {
				expenseDate: line.expenseDate,
				travelCategory: line.travelCategory,
				nights: nightsOf(line),
				amount: Number.isFinite(amount) && amount > 0 ? amount : 0,
			};
		}),
		limits?.limits ?? [],
	);
}

/** Sum of the valid amounts typed so far, in sen. */
export function travelLinesTotal(lines: readonly TTravelLineDraft[]): number {
	return lines.reduce((sum, line) => {
		const amount = amountOf(line);
		return Number.isFinite(amount) && amount > 0 ? sum + amount : sum;
	}, 0);
}

type TLineProblem = 'date' | 'description' | 'amount' | 'nights' | 'receipt' | 'reason';

function lineProblems(line: TTravelLineDraft, verdict: TTravelLimitVerdict | undefined): TLineProblem[] {
	const problems: TLineProblem[] = [];
	const amount = amountOf(line);
	const nights = Number(line.nights);
	if (!/^\d{4}-\d{2}-\d{2}$/.test(line.expenseDate)) problems.push('date');
	if (line.description.trim() === '') problems.push('description');
	if (!Number.isFinite(amount) || amount <= 0) problems.push('amount');
	if (line.travelCategory === 'accommodation' && !(Number.isInteger(nights) && nights >= NIGHTS_MIN && nights <= NIGHTS_MAX)) {
		problems.push('nights');
	}
	if ((receiptRequired(line.travelCategory) && !line.receipt) || (line.receipt && receiptProblem(line.receipt))) {
		problems.push('receipt');
	}
	if (verdict?.isOverLimit && line.overLimitReason.trim().length < TRAVEL_REASON_MIN_LENGTH) problems.push('reason');
	return problems;
}

/** Whether every line is ready to send (the server re-checks all of it). */
export function travelLinesReady(lines: readonly TTravelLineDraft[], limits: TTravelLimits | undefined): boolean {
	const verdicts = travelVerdicts(lines, limits);
	return lines.length > 0 && lines.length <= TRAVEL_LINES_MAX && lines.every((line, index) => lineProblems(line, verdicts[index]).length === 0);
}

/** The lines and their receipts in the shape the API takes. */
export function travelLinesPayload(
	lines: readonly TTravelLineDraft[],
	limits: TTravelLimits | undefined,
): { items: TTravelLineInput[]; receipts: (File | null)[] } {
	const verdicts = travelVerdicts(lines, limits);
	return {
		items: lines.map((line, index) => ({
			expenseDate: line.expenseDate,
			travelCategory: line.travelCategory,
			transportKind: line.travelCategory === 'transport' ? line.transportKind : null,
			nights: nightsOf(line),
			description: line.description.trim(),
			amount: amountOf(line),
			overLimitReason: verdicts[index]?.isOverLimit ? line.overLimitReason.trim() : null,
		})),
		receipts: lines.map((line) => line.receipt),
	};
}

