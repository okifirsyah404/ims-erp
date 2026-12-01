import type { TravelCategory, TravelLimitUnit } from '@drizzle/schemas/finance.schema';

/** One live travel limit (M09-19, BP-4). */
export type TTravelLimitRule = { travelCategory: TravelCategory; unit: TravelLimitUnit; limitAmount: number };

/** What the limit check needs of a line. */
export type TTravelLimitLine = { expenseDate: string; travelCategory: TravelCategory; nights: number | null; amount: number };

/**
 * The verdict for one line: the limit that applied (snapshot) and whether
 * the line, or its day for a per-day limit, went over it.
 */
export type TTravelLimitVerdict = { limitAmount: number | null; isOverLimit: boolean };

/**
 * Checks travel lines against the limits (M09-19, BP-4). Pure.
 *
 * @remarks
 * - `per_line`: the line amount against the limit.
 * - `per_night`: an accommodation line against limit x nights (1 night when
 *   none is given), so the snapshot is that product.
 * - `per_day`: the total of the category on one expense date of the
 *   document; every line of that day is flagged when the total is over.
 *
 * A category without a limit is never over. Amounts are integer sen.
 */
export function checkTravelLimits(lines: readonly TTravelLimitLine[], limits: readonly TTravelLimitRule[]): TTravelLimitVerdict[] {
	const byCategory = new Map(limits.map((limit) => [limit.travelCategory, limit]));
	const dayTotals = new Map<string, number>();
	const dayKey = (line: TTravelLimitLine) => `${line.travelCategory}|${line.expenseDate}`;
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

/** BP-3: every travel line except a meal needs a receipt photo. */
export function travelReceiptRequired(category: TravelCategory): boolean {
	return category !== 'meal';
}

/** BP-4: the shortest reason accepted for a line over its limit. */
export const TRAVEL_REASON_MIN_LENGTH = 10;
