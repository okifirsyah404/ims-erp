import { z } from 'zod';
import { LEAVE_ATTENDANCE_STATUSES, REQUEST_STATUSES } from '@drizzle/schemas/human-resource.schema';
import { docDate, docId, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the leave and overtime routes as `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controller checks each against the service's return
 * type with `AssertDoc<DocFits<.>>`. Nothing here validates a response.
 */

/** The employee a record belongs to, as the HR lists name them. */
export const leavePersonRefSchema = z
	.object({
		id: docId('Employee id'),
		employeeCode: z.string().describe('Employee code'),
		fullName: z.string(),
	})
	.meta({ id: 'LeavePersonRef' })
	.describe('The employee a record belongs to');

/** `data` of `GET /human-resources/leave-types`. */
export const leaveTypeSchema = z
	.object({
		id: docId('Leave type id'),
		code: z.string(),
		name: z.string(),
		attendanceStatus: z.enum(LEAVE_ATTENDANCE_STATUSES).describe('Attendance status written on each day of an approved leave of this type'),
		usesQuota: z.boolean().describe('Whether a request is counted against the annual quota (annual leave)'),
		annualQuotaDays: z.number().int().describe('Days a year; 0 when the type has no quota'),
		isPaid: z.boolean().describe('`false` is unpaid leave: deducted from the salary when the unpaid-leave deduction is switched on'),
		isActive: z.boolean(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'LeaveType' })
	.describe('A leave type');

const decisionFields = {
	status: z.enum(REQUEST_STATUSES).describe('`submitted` -> `approved` | `rejected` | `cancelled`; an approved request can still be cancelled'),
	recordedBy: docUserId('User who recorded the request on the employee’s behalf').nullable(),
	decidedBy: docUserId('User who approved, rejected or cancelled it').nullable(),
	decidedAt: docTimestamp().nullable(),
	decisionNote: z.string().nullable().describe('Note given with the decision'),
};

/** A leave request with its employee and leave type (`data` of the list and of every leave action). */
export const leaveRequestSchema = z
	.object({
		id: docId('Leave request id'),
		employeeId: docId(),
		leaveTypeId: docId(),
		startDate: docDate(),
		endDate: docDate(),
		days: z.number().int().describe('Leave days counted: the dates of the range except Sundays'),
		reason: z.string().nullable(),
		...decisionFields,
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		employee: leavePersonRefSchema.nullable().describe('Null when the employee is no longer visible to the caller'),
		leaveType: z
			.object({ id: docId(), code: z.string(), name: z.string() })
			.nullable()
			.describe('Null when the leave type no longer exists'),
		attachments: z
			.array(z.object({ documentId: docId(), fileId: docId(), fileName: z.string() }))
			.describe('U-20: files attached through the document module (a sick leave carries the doctor\'s letter)'),
	})
	.meta({ id: 'LeaveRequest' })
	.describe('A leave request');

/** An overtime request with its employee. */
export const overtimeRequestSchema = z
	.object({
		id: docId('Overtime request id'),
		employeeId: docId(),
		workDate: docDate('Day the overtime was worked'),
		startTime: z.string().nullable().describe('U-21: start, `HH:MM`; null on hours-only requests'),
		endTime: z.string().nullable().describe('U-21: end, `HH:MM`; earlier than the start means past midnight'),
		hours: z.string().describe('Duration as a decimal string with two decimals (`2.50`), at most 24; pay counts it rounded down to the half hour'),
		reason: z.string().nullable(),
		...decisionFields,
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		employee: leavePersonRefSchema.nullable().describe('Null when the employee is no longer visible to the caller'),
	})
	.meta({ id: 'LeaveOvertimeRequest' })
	.describe('An overtime request');

/** `data` of `GET /human-resources/leave/balances`: one entry per quota leave type. */
export const leaveBalanceSchema = z
	.object({
		leaveType: z.object({ id: docId(), code: z.string(), name: z.string(), annualQuotaDays: z.number().int() }),
		year: z.number().int(),
		approved: z.number().describe('Days of approved requests starting in the year'),
		pending: z.number().describe('Days of submitted requests starting in the year'),
		remaining: z.number().describe('Quota minus approved minus pending; negative when the quota was lowered afterwards'),
	})
	.meta({ id: 'LeaveBalance' })
	.describe('The balance of one quota leave type for an employee and year');
