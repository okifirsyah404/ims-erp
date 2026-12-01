/**
 * Travel line vocabulary and the limit check the portal form runs while the
 * employee fills it in (M09-19, BP-3, BP-4). Pure: no I/O, no i18n, so the
 * unit tests import it directly.
 *
 * @remarks
 * The same rules as the backend's `travel-limit.util.ts`; the server stays
 * authoritative and re-checks every line on submit.
 */

export const TRAVEL_CATEGORIES = ['accommodation', 'meal', 'transport', 'travel_ticket', 'other'] as const;
export type TTravelCategory = (typeof TRAVEL_CATEGORIES)[number];

export const TRAVEL_TRANSPORT_KINDS = ['fuel', 'toll', 'parking', 'other'] as const;
export type TTravelTransportKind = (typeof TRAVEL_TRANSPORT_KINDS)[number];

export type TTravelLimitUnit = 'per_line' | 'per_day' | 'per_night';

/** One live travel limit (amount in sen). */
export type TTravelLimitRule = { travelCategory: TTravelCategory; unit: TTravelLimitUnit; limitAmount: number };

/** What the limit check needs of a line (amount in sen). */
export type TTravelLimitLine = { expenseDate: string; travelCategory: TTravelCategory; nights: number | null; amount: number };

/** The verdict for one line: the limit that applied and whether it went over. */
export type TTravelLimitVerdict = { limitAmount: number | null; isOverLimit: boolean };

/** BP-4: the shortest reason accepted for a line over its limit. */
export const TRAVEL_REASON_MIN_LENGTH = 10;
/** BP-3: the largest receipt file accepted. */
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
/** BP-3: receipt types the server accepts (it sniffs the content). */
export const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
/** Nights on one accommodation line. */
export const NIGHTS_MIN = 1;
export const NIGHTS_MAX = 60;
/** Lines on one settlement or claim. */
export const TRAVEL_LINES_MAX = 50;

/**
 * Checks travel lines against the limits (BP-4).
 *
 * @remarks
 * - `per_line`: the line amount against the limit.
 * - `per_night`: an accommodation line against limit × nights (1 night when
 *   none is given yet).
 * - `per_day`: the total of the category on one expense date in the
 *   document; every line of that day is over when the total is.
 *
 * A category without a limit is never over.
 */
export function checkTravelLimits(
	lines: readonly TTravelLimitLine[],
	limits: readonly TTravelLimitRule[],
): TTravelLimitVerdict[] {
	const byCategory = new Map(limits.map((limit) => [limit.travelCategory, limit]));
	const dayKey = (line: TTravelLimitLine) => `${line.travelCategory}|${line.expenseDate}`;
	const dayTotals = new Map<string, number>();
	for (const line of lines) {
		if (byCategory.get(line.travelCategory)?.unit === 'per_day') {
			dayTotals.set(dayKey(line), (dayTotals.get(dayKey(line)) ?? 0) + line.amount);
		}
	}
	return lines.map((line) => {
		const limit = byCategory.get(line.travelCategory);
		if (!limit) return { limitAmount: null, isOverLimit: false };
		if (limit.unit === 'per_day') {
			return { limitAmount: limit.limitAmount, isOverLimit: (dayTotals.get(dayKey(line)) ?? 0) > limit.limitAmount };
		}
		const cap = limit.unit === 'per_night' ? limit.limitAmount * Math.max(1, line.nights ?? 1) : limit.limitAmount;
		return { limitAmount: cap, isOverLimit: line.amount > cap };
	});
}

/** BP-3: every line except a meal needs a receipt photo. */
export function receiptRequired(category: TTravelCategory): boolean {
	return category !== 'meal';
}

/**
 * BP-3: why a picked receipt file is refused, or `null` when it is fine. A
 * file the browser could not type is left to the server, which reads the
 * content.
 */
export function receiptProblem(file: { type: string; size: number }): 'type' | 'size' | null {
	if (file.type !== '' && !(RECEIPT_TYPES as readonly string[]).includes(file.type)) return 'type';
	if (file.size > RECEIPT_MAX_BYTES) return 'size';
	return null;
}
