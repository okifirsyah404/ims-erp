/**
 * Bupot period helpers of the withholding form (M10-3, OC3). Kept apart from
 * the components so the component files export components only.
 */

/** A bupot period as typed in the form: month `1`–`12` and a 4-digit year. */
export type TPeriodValue = { year: string; month: string };

/** The period of a `YYYY-MM-DD` business date. */
export function periodOfDate(date: string): TPeriodValue {
	const [year = '', month = ''] = date.split('-');
	return { year, month: month === '' ? '' : String(Number(month)) };
}

/** A complete, in-range period (the backend accepts 2000–2100, months 1–12). */
export function isValidPeriod(period: TPeriodValue): boolean {
	const year = Number(period.year);
	const month = Number(period.month);
	return (
		Number.isInteger(year) &&
		year >= 2000 &&
		year <= 2100 &&
		Number.isInteger(month) &&
		month >= 1 &&
		month <= 12
	);
}

/** `MM/YYYY`, or an em dash for a row without a period. */
export function formatWithholdingPeriod(
	year: number | null,
	month: number | null,
): string {
	if (year == null || month == null) return '—';
	return `${String(month).padStart(2, '0')}/${year}`;
}
