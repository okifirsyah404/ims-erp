import { z } from 'zod';
import { TASK_STATUSES } from '@drizzle/schemas/human-resource.schema';
import { periodSchema } from './hr-records.contract';

/**
 * Request schemas of the employee portal's `/me` routes.
 *
 * @remarks
 * These routes never accept an `employeeId`: the employee is resolved from the
 * session by the guard, so a body can only describe the caller's own record.
 * Business dates are Jakarta `YYYY-MM-DD`; times are server-stamped.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

const page = {
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(200).default(20).describe('Rows per page, at most 200'),
};

const period = periodSchema.describe('Month, `YYYY-MM`');

export const myProfileUpdateSchema = z.object({
	nickname: optionalText(100).describe('Nickname; an empty value clears it'),
	phone: optionalText(100).describe('Phone number; an empty value clears it'),
	address: z
		.object({
			addressLine: z.string().trim().min(1).max(500).describe('Street address'),
			villageId: z.uuid().nullish().transform((value) => value ?? null).describe('Village id from the location module'),
			postalCode: z.string().trim().max(10).nullish().transform((value) => value ?? null).describe('Postal code'),
		})
		.nullish()
		.transform((value) => value ?? null)
		.describe('Replaces the primary residence address; omit to leave it as it is'),
});

export const myAttendanceMonthQuerySchema = z.object({ period });

export const myAttendanceListQuerySchema = z.object({
	...page,
	period: periodSchema.optional().describe('Only this month, `YYYY-MM`; without it every month is returned'),
});

export const myScheduleQuerySchema = z.object({ start: z.iso.date().describe('First of the seven days, `YYYY-MM-DD`') });

export const myLeaveBodySchema = z.object({
	leaveTypeId: z.uuid().describe('Leave type, from `GET /human-resources/me/leave-types`'),
	startDate: z.iso.date().describe('First day, `YYYY-MM-DD`'),
	endDate: z.iso.date().describe('Last day, `YYYY-MM-DD`; not before the first day'),
	reason: optionalText(1000).describe('Reason'),
});

export const myLeaveListQuerySchema = z.object({
	...page,
	period: periodSchema.optional().describe('Only this month, `YYYY-MM`'),
});

export const myOvertimeBodySchema = z.object({
	workDate: z.iso.date().describe('Day worked, `YYYY-MM-DD`'),
	hours: z.number().positive().max(24).multipleOf(0.25).describe('Hours worked, in steps of 0.25, at most 24'),
	reason: optionalText(1000).describe('Reason'),
});

export const myOvertimeListQuerySchema = z.object({
	...page,
	period: periodSchema.optional().describe('Only this month, `YYYY-MM`'),
});

export const myTaskListQuerySchema = z.object({
	...page,
	status: z.enum(TASK_STATUSES).optional().describe('Only tasks in this status'),
});

export const myTaskStatusSchema = z.object({ status: z.enum(TASK_STATUSES).describe('open, done or cancelled') });

export type TMyProfileUpdate = z.output<typeof myProfileUpdateSchema>;
export type TMyLeaveBody = z.output<typeof myLeaveBodySchema>;
export type TMyOvertimeBody = z.output<typeof myOvertimeBodySchema>;
export type TMyAttendanceListQuery = z.output<typeof myAttendanceListQuerySchema>;
export type TMyLeaveListQuery = z.output<typeof myLeaveListQuerySchema>;
export type TMyOvertimeListQuery = z.output<typeof myOvertimeListQuerySchema>;
export type TMyTaskListQuery = z.output<typeof myTaskListQuerySchema>;
