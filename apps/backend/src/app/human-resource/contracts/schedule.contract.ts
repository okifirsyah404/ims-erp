import { z } from 'zod';

/**
 * Request schemas of the employee work schedule (ERP-0118). Business dates are
 * Jakarta `YYYY-MM-DD` strings; shift times `HH:MM` in Asia/Jakarta. A day off
 * carries no times; a working day carries both (an end earlier than the start
 * is an overnight shift).
 */

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM');

/** The most days one fill may cover (about two months). */
export const MAX_FILL_DAYS = 62;

const shiftFields = {
	isDayOff: z.boolean().default(false).describe('A day off carries no times; a working day needs both'),
	shiftStart: time.nullish().transform((value) => value ?? null).describe('Shift start, `HH:MM` (Asia/Jakarta)'),
	shiftEnd: time.nullish().transform((value) => value ?? null).describe('Shift end, `HH:MM`; earlier than the start means an overnight shift'),
	shiftLabel: z
		.string()
		.trim()
		.max(100)
		.nullish()
		.transform((value) => (value ? value : null))
		.describe('Free label of the shift'),
};

type TShiftShape = { isDayOff: boolean; shiftStart: string | null; shiftEnd: string | null };

/** A day off has no times; a working day needs both. */
const shiftIsConsistent = (value: TShiftShape) =>
	value.isDayOff ? value.shiftStart === null && value.shiftEnd === null : value.shiftStart !== null && value.shiftEnd !== null;
const shiftMessage = { message: 'A working day needs a start and an end; a day off has neither', path: ['shiftStart'] };

/** One shift, as the per-day pattern of a fill. */
export const shiftSchema = z.object(shiftFields).refine(shiftIsConsistent, shiftMessage);

/** One cell of the grid: an employee on a date. */
export const scheduleBodySchema = z
	.object({ employeeId: z.uuid().describe('Employee the shift is for'), workDate: z.iso.date().describe('Date of the shift, `YYYY-MM-DD`'), ...shiftFields })
	.refine(shiftIsConsistent, shiftMessage);

export const scheduleWeekQuerySchema = z.object({ start: z.iso.date().describe('First of the seven days, `YYYY-MM-DD` (the screen sends a Monday)') });

/**
 * Fills a date range from a weekly pattern (Monday first). Cells that already
 * have a schedule are skipped, never overwritten. Without `employeeIds` every
 * visible active employee is filled.
 */
export const scheduleFillSchema = z
	.object({
		from: z.iso.date().describe('First date to fill, `YYYY-MM-DD`'),
		to: z.iso.date().describe('Last date to fill, not before `from`; the range covers at most 62 days'),
		employeeIds: z.array(z.uuid()).min(1).max(500).optional().describe('Employees to fill; omit for every visible active employee'),
		pattern: z.array(shiftSchema).length(7).describe('The weekly pattern: seven shifts, Monday first'),
	})
	.refine((value) => value.to >= value.from, { message: 'The end date is before the start date', path: ['to'] });

/**
 * Deletes the schedules of several employees over a date range at once (U-16,
 * decision RU-10). With `dryRun` nothing is deleted: the answer only counts
 * the cells that would go, for the confirmation summary.
 */
export const scheduleBulkDeleteSchema = z
	.object({
		employeeIds: z.array(z.uuid()).min(1).max(500).describe('Employees whose schedules are deleted'),
		from: z.iso.date().describe('First date, `YYYY-MM-DD`'),
		to: z.iso.date().describe('Last date, not before `from`; the range covers at most 62 days'),
		dryRun: z.boolean().default(false).describe('Only count the cells that would be deleted'),
	})
	.refine((value) => value.to >= value.from, { message: 'The end date is before the start date', path: ['to'] });

export type TScheduleBody = z.output<typeof scheduleBodySchema>;
export type TScheduleBulkDelete = z.output<typeof scheduleBulkDeleteSchema>;
export type TScheduleFill = z.output<typeof scheduleFillSchema>;
export type TShift = z.output<typeof shiftSchema>;
