import { z } from 'zod';
import { docDate, docId } from '@http/openapi-fields';
import { employeePersonRefSchema } from './employee-response.contract';

/**
 * Response bodies of the schedule routes (`/human-resources/schedules`) and of
 * the employee's own schedule in the portal. Shift times are `HH:MM` in
 * Asia/Jakarta; an end earlier than the start is an overnight shift.
 */

/** One cell of the schedule grid: an employee's shift on a date. */
export const scheduleEntrySchema = z
	.object({
		id: docId(),
		employeeId: docId(),
		workDate: docDate(),
		shiftStart: z.string().nullable().describe('Shift start (`HH:MM`); `null` on a day off'),
		shiftEnd: z.string().nullable().describe('Shift end (`HH:MM`); `null` on a day off'),
		shiftLabel: z.string().nullable().describe('Free label of the shift, e.g. "Morning"'),
		isDayOff: z.boolean(),
	})
	.meta({ id: 'ScheduleEntry' });

/** The week grid: seven dates and one row per employee. */
export const scheduleWeekSchema = z
	.object({
		start: docDate('First day of the window'),
		dates: z.array(docDate()).describe('The seven dates of the window, in order'),
		rows: z.array(
			z.object({
				employee: employeePersonRefSchema,
				cells: z.record(z.string(), scheduleEntrySchema.nullable()).describe('One entry per date of `dates` (`YYYY-MM-DD` keys); `null` where nothing is scheduled'),
			}),
		),
	})
	.meta({ id: 'ScheduleWeek' });

/** `data` of `POST /human-resources/schedules/fill`. */
export const scheduleFillResultSchema = z.object({
	created: z.number().int().describe('Cells created'),
	skipped: z.number().int().describe('Cells left as they are because the employee already had a schedule that day'),
});

/** `data` of `POST /human-resources/schedules/bulk-delete` (U-16). */
export const scheduleBulkDeleteResultSchema = z
	.object({
		removed: z.number().int().describe('Cells deleted, or with `dryRun` the cells that would be deleted'),
		dryRun: z.boolean().describe('True when nothing was deleted (count only)'),
	})
	.meta({ id: 'ScheduleBulkDeleteResult' });
