/**
 * Pure rules of the daily work report (B-44, LK-1 to LK-6). Business dates
 * are Jakarta `YYYY-MM-DD` strings.
 */

/** LK-3: a missed day may be caught up at most this many days later. */
export const WORK_REPORT_CATCH_UP_DAYS = 2;

/** LK-2: photo evidence per report. */
export const WORK_REPORT_MAX_PHOTOS = 5;
export const WORK_REPORT_PHOTO_MAX_BYTES = 10 * 1024 * 1024;

/** The four aspects the owner scores 1 to 5 (LK-6). */
export const WORK_REPORT_ASPECTS = ['attendance', 'timeliness', 'quality', 'completeness'] as const;
export type TWorkReportAspect = (typeof WORK_REPORT_ASPECTS)[number];

/** `date` + `days` (may be negative). */
export function shiftDate(date: string, days: number): string {
	const value = new Date(`${date}T00:00:00Z`);
	value.setUTCDate(value.getUTCDate() + days);
	return value.toISOString().slice(0, 10);
}

/**
 * Whether a report for `reportDate` may be filed (or edited) on `today`:
 * `ok` from the date itself up to {@link WORK_REPORT_CATCH_UP_DAYS} days
 * later; `future` before the date; `tooLate` after the window.
 */
export function filingWindow(reportDate: string, today: string): 'ok' | 'future' | 'tooLate' {
	if (reportDate > today) return 'future';
	return reportDate >= shiftDate(today, -WORK_REPORT_CATCH_UP_DAYS) ? 'ok' : 'tooLate';
}

/** Monday of the week holding `date` (weeks run Monday to Sunday). */
export function weekStart(date: string): string {
	const day = new Date(`${date}T00:00:00Z`).getUTCDay();
	return shiftDate(date, -((day + 6) % 7));
}

/**
 * The period a weekly or monthly report covers, from any date inside it:
 * Monday–Sunday, or the calendar month.
 */
export function periodRange(type: 'week' | 'month', date: string): { start: string; end: string } {
	if (type === 'week') {
		const start = weekStart(date);
		return { start, end: shiftDate(start, 6) };
	}
	const [year, month] = date.split('-').map(Number);
	const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
	const mm = String(month).padStart(2, '0');
	return { start: `${year}-${mm}-01`, end: `${year}-${mm}-${String(last).padStart(2, '0')}` };
}

/**
 * Working days of a range: every day except Sunday (the leave rule's
 * calendar; public holidays are not in the ERP yet, KF-H3), capped at
 * `until` so a running week does not count days still to come.
 */
export function workingDays(start: string, end: string, until?: string): string[] {
	const last = until && until < end ? until : end;
	const days: string[] = [];
	for (let day = start; day <= last; day = shiftDate(day, 1)) {
		if (new Date(`${day}T00:00:00Z`).getUTCDay() !== 0) days.push(day);
	}
	return days;
}
