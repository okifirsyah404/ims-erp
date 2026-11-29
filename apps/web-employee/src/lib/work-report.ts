/**
 * Daily work report rules on the portal side (B-44, LK-3), mirroring the
 * backend's filing window: a report is filed that day or caught up at most
 * two days later. UX only; the server refuses the same dates.
 */
export const WORK_REPORT_CATCH_UP_DAYS = 2;

/** `date` + `days` (may be negative), on business dates. */
export function shiftBusinessDate(date: string, days: number): string {
	const value = new Date(`${date}T00:00:00Z`);
	value.setUTCDate(value.getUTCDate() + days);
	return value.toISOString().slice(0, 10);
}

/** The earliest date that can still be filed today. */
export function earliestFilingDate(today: string): string {
	return shiftBusinessDate(today, -WORK_REPORT_CATCH_UP_DAYS);
}

/** Whether a report for `date` can still be filed or edited on `today`. */
export function canFile(date: string, today: string): boolean {
	return date <= today && date >= earliestFilingDate(today);
}

/** `HH:MM` (Jakarta) of a saved report's timestamp. */
export function filedAtTime(submittedAt: string | number): string {
	const at = new Date(new Date(submittedAt).getTime() + 7 * 3_600_000);
	return at.toISOString().slice(11, 16);
}
