import { z } from 'zod';
import { ATTENDANCE_SOURCES, ATTENDANCE_STATUSES } from '@drizzle/schemas/human-resource.schema';
import { docDate, docId } from '@http/openapi-fields';
import { employeePersonRefSchema } from './employee-response.contract';

/**
 * Response bodies of the attendance routes (`/human-resources/attendances`)
 * and of the employee's own attendance in the portal.
 *
 * @remarks
 * Times are `HH:MM` in Asia/Jakarta, not instants.
 */

const status = z.enum(ATTENDANCE_STATUSES).describe('present, permit, sick, leave, absent or holiday');
const source = z
	.enum(ATTENDANCE_SOURCES)
	.describe('How the row was written: `manual` (HR), `import` (spreadsheet), `leave` (an approved leave; owned by that leave) or `self` (the employee checked in)');
const time = (text: string) => z.string().nullable().describe(`${text} (\`HH:MM\`, Asia/Jakarta)`);

/** The attendance of one employee on one day, without its identity. */
export const attendanceViewSchema = z.object({
	status,
	checkIn: time('Check-in time'),
	checkOut: time('Check-out time'),
	notes: z.string().nullable(),
	source,
	leaveRequestId: docId('The approved leave that wrote this day; set only when `source` is `leave`').nullable(),
});

/** One attendance row of the list view. */
export const attendanceRecordSchema = attendanceViewSchema
	.extend({
		id: docId(),
		employeeId: docId(),
		attendanceDate: docDate(),
		employee: employeePersonRefSchema.nullable().describe('`null` when the employee is no longer visible to the caller'),
	})
	.meta({ id: 'AttendanceRecord' });

/** One row of the day sheet: an employee working that day and their record, if any. */
export const attendanceDayRowSchema = z
	.object({
		employee: employeePersonRefSchema,
		record: attendanceViewSchema.nullable().describe('`null` when nothing was recorded for that day'),
		siteCheckIn: z.boolean().describe('U-17: a field or freelance employee, who records attendance by site check-in'),
	})
	.meta({ id: 'AttendanceDayRow' });

/** Status counts of one employee in a month. */
export const attendanceMonthRowSchema = z
	.object({
		employee: employeePersonRefSchema,
		counts: z
			.object({
				present: z.number().int(),
				permit: z.number().int(),
				sick: z.number().int(),
				leave: z.number().int(),
				absent: z.number().int(),
				holiday: z.number().int(),
			})
			.describe('Number of days in each status'),
	})
	.meta({ id: 'AttendanceMonthRow' });

/** `data` of `PUT /human-resources/attendances/day`. */
export const attendanceDaySavedSchema = z.object({
	saved: z.number().int().describe('Rows written'),
	skipped: z.number().int().describe('Entries left alone because an approved leave owns that day'),
});

/** `data` of the delete routes. */
export const removedSchema = z.object({ removed: z.literal(true) });
