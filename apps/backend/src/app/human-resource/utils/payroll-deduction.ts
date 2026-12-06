import { periodRange } from './hr';

/**
 * Attendance-based pay of one employee for one month (B-39, PG-1 to PG-6,
 * KF-H2): pure arithmetic, no I/O, so the owner's worked examples can be
 * tested directly.
 *
 * @remarks
 * - Working days (PG-2): per date, the employee's schedule decides (a shift
 *   or a day off); a date without a schedule row counts Monday to Saturday
 *   (B-39-F1: a schedule filled for part of the month no longer shrinks the
 *   month and inflates the daily rate).
 * - Daily rate: base salary / working days. Each day-based deduction is
 *   `round(base x days / working days)`, so 22 days of Rp 4.400.000 give
 *   exactly Rp 200.000 per day.
 * - Absent: an attendance row `absent` on a working day.
 * - Unpaid leave: an attendance row written by an approved leave request of a
 *   leave type that is not paid.
 * - Late: a `present` check-in later than the shift start plus the tolerance.
 * - Field day (PG-6, KL-8, KL-9): a verified project site check-in. It counts
 *   as present and is never late (there is no field start time yet).
 * - Pro rata: working days before the hire date or from the termination date.
 * - Overtime pay (KF-H2): approved hours x a flat hourly rate, or by default
 *   1/173 of the base salary with 1.5x the first hour of a day and 2x after.
 * - A switched-off deduction still reports its counts, at Rp 0. Together the
 *   deductions never exceed the base salary.
 */

/** The payroll deduction settings (`human_resource.settings`, group `payroll`). */
export type TDeductionSettings = {
	absenceEnabled: boolean;
	unpaidLeaveEnabled: boolean;
	lateEnabled: boolean;
	prorateEnabled: boolean;
	/** Minutes after the shift start that still count as on time. */
	lateToleranceMinutes: number;
	/** Minor units per late arrival. */
	lateDeductionAmount: number;
	overtimePayEnabled: boolean;
	/** Minor units per hour; `null` = statutory (1/173 of base, 1.5x / 2x). */
	overtimeHourlyRate: number | null;
};

export const DEDUCTION_DEFAULTS: TDeductionSettings = {
	absenceEnabled: false,
	unpaidLeaveEnabled: false,
	lateEnabled: false,
	prorateEnabled: false,
	lateToleranceMinutes: 15,
	lateDeductionAmount: 0,
	overtimePayEnabled: false,
	overtimeHourlyRate: null,
};

/** Statutory monthly-to-hourly divisor (PP 35/2021, art. 31). */
export const OVERTIME_HOURS_PER_MONTH = 173;

export type TAttendancePayInput = {
	period: string;
	baseSalary: number;
	/** Business dates (Asia/Jakarta). */
	hireDate: string | null;
	terminationDate: string | null;
	/** The employee's schedule rows in the month. */
	schedule: { date: string; start: string | null; dayOff: boolean }[];
	attendance: { date: string; status: string; checkInAt: Date | null; leaveRequestId: string | null }[];
	/** Approved leave requests whose type is unpaid. */
	unpaidLeaveIds: ReadonlySet<string>;
	/** Dates with a verified project site check-in. */
	fieldDates: ReadonlySet<string>;
	/** Approved overtime of the month, one entry per request. */
	overtime: { date: string; hours: number }[];
	/** U-21 (RU-16): the employee's own hourly overtime rate; null = the company rate or the formula. */
	overtimeHourlyRate?: number | null;
	settings: TDeductionSettings;
};

export type TAttendancePay = {
	workingDays: number;
	absentDays: number;
	unpaidLeaveDays: number;
	lateCount: number;
	fieldDays: number;
	overtimeHours: number;
	absenceDeduction: number;
	unpaidLeaveDeduction: number;
	lateDeduction: number;
	prorateDeduction: number;
	overtimePay: number;
	/** `false` when overtime pay is switched off: the caller keeps what HR entered. */
	overtimeComputed: boolean;
};

/**
 * U-21 (RU-15): the hours an overtime is paid for: rounded down to the half
 * hour (1 h 20 min is paid as 1 h).
 */
export function paidOvertimeHours(hours: number): number {
	return Math.floor(Math.round(hours * 100) / 50) / 2;
}

/** Which rule priced an overtime (U-21, RU-16). */
export type TOvertimeRule = 'employee' | 'company' | 'formula' | 'off';

/**
 * The pay of one overtime request (U-21): the paid hours (rounded down to the
 * half hour) at the employee's own rate, else the company rate, else the
 * PP 35/2021 formula (base salary / 173, first hour x 1.5, then x 2). Off
 * when overtime pay is switched off.
 */
export function overtimePayOf(
	hours: number,
	baseSalary: number,
	employeeRate: number | null,
	settings: Pick<TDeductionSettings, 'overtimePayEnabled' | 'overtimeHourlyRate'>,
): { paidHours: number; pay: number; rule: TOvertimeRule } {
	const paidHours = paidOvertimeHours(hours);
	if (!settings.overtimePayEnabled) return { paidHours, pay: 0, rule: 'off' };
	if (employeeRate !== null) return { paidHours, pay: Math.round(employeeRate * paidHours), rule: 'employee' };
	if (settings.overtimeHourlyRate !== null) return { paidHours, pay: Math.round(settings.overtimeHourlyRate * paidHours), rule: 'company' };
	const weighted = Math.min(paidHours, 1) * 1.5 + Math.max(paidHours - 1, 0) * 2;
	return { paidHours, pay: Math.round((baseSalary / OVERTIME_HOURS_PER_MONTH) * weighted), rule: 'formula' };
}

/** Every date of the month, `YYYY-MM-DD`. */
function monthDates(period: string): string[] {
	const { start, end } = periodRange(period);
	const dates: string[] = [];
	for (let day = Number(start.slice(8)); day <= Number(end.slice(8)); day += 1) {
		dates.push(`${period}-${String(day).padStart(2, '0')}`);
	}
	return dates;
}

/** Minutes after midnight in Asia/Jakarta (UTC+7, no DST). */
function jakartaMinutes(at: Date): number {
	const shifted = new Date(at.getTime() + 7 * 3_600_000);
	return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** The attendance-based pay of one employee for one month. */
export function attendancePay(input: TAttendancePayInput): TAttendancePay {
	const { settings, baseSalary } = input;
	const scheduled = new Map(input.schedule.map((row) => [row.date, row]));
	const dates = monthDates(input.period);
	const working = new Set(
		dates.filter((date) => {
			const row = scheduled.get(date);
			return row ? !row.dayOff : new Date(`${date}T00:00:00Z`).getUTCDay() !== 0;
		}),
	);
	const workingDays = working.size;

	// Pro rata: working days outside the employment.
	const outside = new Set(
		[...working].filter(
			(date) => (input.hireDate !== null && date < input.hireDate) || (input.terminationDate !== null && date >= input.terminationDate),
		),
	);
	const counted = (date: string) => working.has(date) && !outside.has(date);
	const fieldDays = [...input.fieldDates].filter(counted).length;

	let absentDays = 0;
	let unpaidLeaveDays = 0;
	let lateCount = 0;
	for (const row of input.attendance) {
		if (!counted(row.date)) continue;
		const field = input.fieldDates.has(row.date);
		if (row.status === 'absent' && !field) absentDays += 1;
		else if (row.leaveRequestId && input.unpaidLeaveIds.has(row.leaveRequestId)) unpaidLeaveDays += 1;
		else if (row.status === 'present' && row.checkInAt && !field) {
			const start = scheduled.get(row.date)?.start;
			if (start && jakartaMinutes(row.checkInAt) - minutesOf(start) > settings.lateToleranceMinutes) lateCount += 1;
		}
	}

	const days = (count: number) => (workingDays === 0 ? 0 : Math.round((baseSalary * count) / workingDays));
	let remaining = baseSalary;
	const take = (amount: number) => {
		const taken = Math.min(amount, remaining);
		remaining -= taken;
		return taken;
	};
	const prorateDeduction = settings.prorateEnabled ? take(days(outside.size)) : 0;
	const absenceDeduction = settings.absenceEnabled ? take(days(absentDays)) : 0;
	const unpaidLeaveDeduction = settings.unpaidLeaveEnabled ? take(days(unpaidLeaveDays)) : 0;
	const lateDeduction = settings.lateEnabled ? take(lateCount * settings.lateDeductionAmount) : 0;

	const overtime = input.overtime.filter((entry) => !outside.has(entry.date));
	const overtimeHours = Math.round(overtime.reduce((sum, entry) => sum + entry.hours, 0) * 100) / 100;
	const overtimePay = settings.overtimePayEnabled
		? overtime.reduce((sum, entry) => sum + overtimePayOf(entry.hours, baseSalary, input.overtimeHourlyRate ?? null, settings).pay, 0)
		: 0;

	return {
		workingDays,
		absentDays,
		unpaidLeaveDays,
		lateCount,
		fieldDays,
		overtimeHours,
		absenceDeduction,
		unpaidLeaveDeduction,
		lateDeduction,
		prorateDeduction,
		overtimePay,
		overtimeComputed: settings.overtimePayEnabled,
	};
}

/** The sum of the four attendance deductions. */
export const attendanceDeductions = (pay: Pick<TAttendancePay, 'absenceDeduction' | 'unpaidLeaveDeduction' | 'lateDeduction' | 'prorateDeduction'>) =>
	pay.absenceDeduction + pay.unpaidLeaveDeduction + pay.lateDeduction + pay.prorateDeduction;
