import { z } from 'zod';
import {
	ATTENDANCE_STATUSES,
	MANUAL_ATTENDANCE_STATUSES,
	REQUEST_STATUSES,
	SALARY_ALLOWANCE_CATEGORIES,
	SALARY_DEDUCTION_CATEGORIES,
	TASK_STATUSES,
} from '@drizzle/schemas/human-resource.schema';

/**
 * Request schemas of the M08 employee records (attendance,
 * leave, overtime, tasks, salary summary) on top of ERP-0034 employees. Business dates are
 * Jakarta `YYYY-MM-DD` strings, times `HH:MM`, money IDR minor units.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const time = z
	.string()
	.regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM')
	.nullish()
	.transform((value) => value ?? null);
export const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM');

const page = {
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(200).default(20),
};

// Attendance ----------------------------------------------------------------

export const attendanceEntrySchema = z.object({
	employeeId: z.uuid(),
	// U-17 (RU-12): `leave` only comes from an approved leave request.
	status: z.enum(MANUAL_ATTENDANCE_STATUSES, { error: 'Leave is recorded from the Leave menu, not entered by hand' }),
	checkIn: time,
	checkOut: time,
	notes: optionalText(500),
});

export const attendanceDaySchema = z.object({
	date: z.iso.date(),
	entries: z.array(attendanceEntrySchema).min(1).max(500),
});

export const attendanceDayQuerySchema = z.object({ date: z.iso.date() });

/** One attendance row entered on its own (the list view). */
export const attendanceRecordSchema = attendanceEntrySchema.extend({ date: z.iso.date() });

export const attendanceListQuerySchema = z.object({
	...page,
	employeeId: z.uuid().optional(),
	from: z.iso.date().optional(),
	to: z.iso.date().optional(),
	status: z.enum(ATTENDANCE_STATUSES).optional(),
	sort: z.enum(['attendanceDate', 'status', 'checkInAt', 'createdAt']).default('createdAt'),
	order: z.enum(['asc', 'desc']).default('desc'),
});
export const attendanceMonthQuerySchema = z.object({ period: periodSchema });

// Leave and overtime -------------------------------------------------------

export const leaveBodySchema = z.object({
	employeeId: z.uuid(),
	leaveTypeId: z.uuid(),
	startDate: z.iso.date(),
	endDate: z.iso.date(),
	reason: optionalText(1000),
});

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM');

/** Minutes from `start` to `end` (`HH:MM`); an end before the start ran past midnight. */
export function overtimeMinutes(start: string, end: string): number {
	const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
	const span = minutes(end) - minutes(start);
	return span > 0 ? span : span + 24 * 60;
}

/**
 * An overtime request (U-21, RU-15): the start and end times, from which the
 * hours are computed (two decimals), or, for older clients, the hours alone.
 */
export const overtimeBodySchema = z
	.object({
		employeeId: z.uuid(),
		workDate: z.iso.date(),
		startTime: clock.nullish().describe('Start, `HH:MM` (Asia/Jakarta); with `endTime` the hours are computed'),
		endTime: clock.nullish().describe('End, `HH:MM`; earlier than the start means it ran past midnight'),
		hours: z.number().positive().max(24).optional().describe('Hours, when no start and end are given'),
		reason: optionalText(1000),
	})
	.refine((body) => (body.startTime ? Boolean(body.endTime) : !body.endTime), { message: 'Give both the start and the end time', path: ['endTime'] })
	.refine((body) => Boolean(body.startTime) || body.hours !== undefined, { message: 'Give the start and end time, or the hours', path: ['startTime'] })
	.refine((body) => !body.startTime || !body.endTime || body.startTime !== body.endTime, { message: 'The end time equals the start time', path: ['endTime'] })
	.transform((body) => ({
		employeeId: body.employeeId,
		workDate: body.workDate,
		startTime: body.startTime ?? null,
		endTime: body.endTime ?? null,
		hours: body.startTime && body.endTime ? Math.round((overtimeMinutes(body.startTime, body.endTime) / 60) * 100) / 100 : body.hours!,
		reason: body.reason,
	}));

/** U-21: the estimated pay of an overtime before it is recorded. */
export const overtimeEstimateQuerySchema = z.object({
	employeeId: z.uuid().describe('Employee the overtime is for'),
	workDate: z.iso.date().describe('Day of the overtime; picks the salary period in force'),
	hours: z.coerce.number().positive().max(24).describe('Duration in hours'),
});

export const decisionSchema = z.object({ note: optionalText(1000) });

/** Server-side sort of the leave list (whitelisted columns, id tie-breaker). */
export const leaveListQuerySchema = z.object({
	...page,
	employeeId: z.uuid().optional(),
	status: z.enum(REQUEST_STATUSES).optional(),
	period: periodSchema.optional(),
	sort: z.enum(['startDate', 'endDate', 'days', 'status', 'createdAt']).default('createdAt'),
	order: z.enum(['asc', 'desc']).default('desc'),
});

/** Server-side sort of the overtime list (whitelisted columns, id tie-breaker). */
export const overtimeListQuerySchema = z.object({
	...page,
	employeeId: z.uuid().optional(),
	status: z.enum(REQUEST_STATUSES).optional(),
	period: periodSchema.optional(),
	sort: z.enum(['workDate', 'hours', 'status', 'createdAt']).default('createdAt'),
	order: z.enum(['asc', 'desc']).default('desc'),
});

export const balanceQuerySchema = z.object({ employeeId: z.uuid(), year: z.coerce.number().int().min(2000).max(2100) });

// Tasks ---------------------------------------------------------------------

export const taskBodySchema = z.object({
	employeeId: z.uuid(),
	title: z.string().trim().min(1).max(200),
	description: optionalText(2000),
	dueDate: z.iso.date().nullish().transform((value) => value ?? null),
});

export const taskStatusSchema = z.object({ status: z.enum(TASK_STATUSES) });

export const taskListQuerySchema = z.object({
	...page,
	employeeId: z.uuid().optional(),
	status: z.enum(TASK_STATUSES).optional(),
	sort: z.enum(['title', 'status', 'dueDate', 'createdAt']).default('createdAt'),
	order: z.enum(['asc', 'desc']).default('desc'),
});

// Salary summaries -----------------------------------------------------------

/** U-23 (RU-18): one itemised allowance or other deduction of a salary record. */
export const salaryItemSchema = z.discriminatedUnion('kind', [
	z.object({
		kind: z.literal('allowance'),
		category: z.enum(SALARY_ALLOWANCE_CATEGORIES).describe('transport, meal, position or other'),
		description: optionalText(200).describe('Printed on the payslip'),
		amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).describe('IDR minor units'),
	}),
	z.object({
		kind: z.literal('deduction'),
		category: z.enum(SALARY_DEDUCTION_CATEGORIES).describe('cash_advance, fine, loan, uniform_tools or other'),
		description: optionalText(200).describe('Printed on the payslip, e.g. "Kasbon 2 dari 5"'),
		amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).describe('IDR minor units'),
	}),
]);
export type TSalaryItem = z.output<typeof salaryItemSchema>;

/** Sums of the item lines per kind. */
export function salaryItemTotals(items: readonly Pick<TSalaryItem, 'kind' | 'amount'>[]): { allowances: number; deductions: number } {
	return items.reduce(
		(totals, item) => (item.kind === 'allowance' ? { ...totals, allowances: totals.allowances + item.amount } : { ...totals, deductions: totals.deductions + item.amount }),
		{ allowances: 0, deductions: 0 },
	);
}

export const salaryBodySchema = z.object({
	period: periodSchema,
	employeeId: z.uuid(),
	baseSalary: money,
	allowances: money.default(0),
	overtimePay: money.default(0),
	bonus: money.default(0),
	/** Other deductions, on top of the four attendance deductions below (B-39). */
	deductions: money.default(0),
	/** B-39 (PG-5): attendance deductions, editable by HR before approval. */
	absenceDeduction: money.default(0),
	unpaidLeaveDeduction: money.default(0),
	lateDeduction: money.default(0),
	prorateDeduction: money.default(0),
	notes: optionalText(1000),
	/**
	 * U-23 (RU-18): itemised lines. When sent, they replace the record's lines;
	 * `allowances` is then the fixed allowances (the lines are added on top) and
	 * `deductions` the other deductions besides the lines (usually 0).
	 */
	items: z.array(salaryItemSchema).max(30).optional().describe('Itemised allowances and other deductions, printed on the payslip'),
});

export const salaryPeriodQuerySchema = z.object({ period: periodSchema });

/** B-45: the freelance pay recap period, at most 62 days. */
export const freelancePayQuerySchema = z
	.object({ from: z.iso.date(), to: z.iso.date() })
	.refine((value) => value.from <= value.to, { message: 'from must not be after to', path: ['to'] })
	.refine((value) => (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000 <= 62, {
		message: 'The period is at most 62 days',
		path: ['to'],
	});

export const recordIdParamSchema = z.object({ id: z.uuid() });

export type TAttendanceEntry = z.output<typeof attendanceEntrySchema>;
export type TAttendanceRecordBody = z.output<typeof attendanceRecordSchema>;
export type TAttendanceListQuery = z.output<typeof attendanceListQuerySchema>;
export type TLeaveBody = z.output<typeof leaveBodySchema>;
export type TOvertimeBody = z.output<typeof overtimeBodySchema>;
/** What the overtime service takes: the employee portal still sends hours only (no times). */
export type TOvertimeInput = Omit<TOvertimeBody, 'startTime' | 'endTime'> & { startTime?: string | null; endTime?: string | null };
export type TLeaveListQuery = z.output<typeof leaveListQuerySchema>;
export type TOvertimeListQuery = z.output<typeof overtimeListQuerySchema>;
export type TTaskBody = z.output<typeof taskBodySchema>;
export type TOvertimeEstimateQuery = z.output<typeof overtimeEstimateQuerySchema>;
export type TTaskListQuery = z.output<typeof taskListQuerySchema>;
export type TSalaryBody = z.output<typeof salaryBodySchema>;

/**
 * Which employees' records the caller sees: company-level employees and
 * those of the caller's active organization, or all of them for an
 * application admin — the same rule as ERP-0034's employee list.
 */
export type THrScope = { organizationId: string; all: boolean };

/** Server-derived caller context of the M08 record endpoints. */
export type THrContext = {
	actorUserId: string;
	scope: THrScope;
	/** `employee:read_private`: NIK and bank account unmasked. */
	canReadPrivate: boolean;
	/** P7-3 (K1): the actor's roles in the resolved organization (the owner may decide their own request). */
	roles?: readonly string[];
	/** P7-3: the actor's email, for a readable audit row. */
	actorEmail?: string | null;
};
