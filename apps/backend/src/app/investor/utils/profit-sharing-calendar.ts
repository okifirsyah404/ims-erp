import type { ProfitSharingFrequency } from '@drizzle/schemas/investor.schema';

/**
 * Calendar of the profit-sharing periods (ERP-0254, G11).
 *
 * @remarks
 * Periods are calendar aligned: a monthly period starts every month, a
 * quarterly one in January/April/July/October, a semiannual one in January
 * and July, an annual one in January. Every size divides the year, so a date
 * aligned to the larger of two frequencies is aligned to both. Dates are
 * Jakarta business dates `YYYY-MM-DD`; pure functions, no clock.
 */

/** Months per period of each frequency. */
export const FREQUENCY_MONTHS: Record<ProfitSharingFrequency, number> = {
	monthly: 1,
	quarterly: 3,
	semiannual: 6,
	annual: 12,
};

const pad = (value: number) => String(value).padStart(2, '0');

/** `YYYY-MM-DD` of the first day of a month (`month` may overflow, e.g. 13 = next January). */
export function firstOfMonth(year: number, month: number): string {
	const index = year * 12 + (month - 1);
	return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}-01`;
}

/** Last day of the month of `year`/`month` (1-12). */
export function lastOfMonth(year: number, month: number): string {
	const day = new Date(Date.UTC(year, month, 0)).getUTCDate();
	return `${year}-${pad(month)}-${pad(day)}`;
}

/** `[year, month]` of a business date. */
export function yearMonthOf(date: string): [number, number] {
	const [year = 1970, month = 1] = date.split('-').map(Number);
	return [year, month];
}

/** The business date `days` after (or before, when negative) `date`. */
export function addDays(date: string, days: number): string {
	const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
	return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Days from `from` to `to`, both included. */
export function daysInclusive(from: string, to: string): number {
	return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** True when `date` is the first day of a period of `months` months. */
export function isAligned(date: string, months: number): boolean {
	const [, month] = yearMonthOf(date);
	return date.endsWith('-01') && (month - 1) % months === 0;
}

/** The calendar period of `months` months containing `date`. */
export function periodContaining(date: string, months: number): { start: string; end: string } {
	const [year, month] = yearMonthOf(date);
	const startMonth = Math.floor((month - 1) / months) * months + 1;
	const start = firstOfMonth(year, startMonth);
	const [endYear, endMonth] = yearMonthOf(firstOfMonth(year, startMonth + months - 1));
	return { start, end: lastOfMonth(endYear, endMonth) };
}

/** First day of the next period of `months` months after the one containing `date`. */
export function nextBoundary(date: string, months: number): string {
	return addDays(periodContaining(date, months).end, 1);
}

/** Every month of `[start, end]` as `{ year, month, key: 'YYYY-MM' }`. */
export function monthsOf(start: string, end: string): Array<{ year: number; month: number; key: string }> {
	const months: Array<{ year: number; month: number; key: string }> = [];
	let [year, month] = yearMonthOf(start);
	const [endYear, endMonth] = yearMonthOf(end);
	while (year < endYear || (year === endYear && month <= endMonth)) {
		months.push({ year, month, key: `${year}-${pad(month)}` });
		month += 1;
		if (month > 12) {
			month = 1;
			year += 1;
		}
	}
	return months;
}

/**
 * Effective date of a new settings version (G11): the next boundary after
 * `today` of the larger of the current and the new frequency, so a change of
 * frequency never cuts a running period (quarterly → monthly waits for the
 * next quarter; monthly → annual waits for the next year).
 */
export function nextEffectiveFrom(
	today: string,
	frequency: ProfitSharingFrequency,
	current: ProfitSharingFrequency | null,
): string {
	const months = Math.max(FREQUENCY_MONTHS[frequency], current ? FREQUENCY_MONTHS[current] : 1);
	return nextBoundary(today, months);
}
