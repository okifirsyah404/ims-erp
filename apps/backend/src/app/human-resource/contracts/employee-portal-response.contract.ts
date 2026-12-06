import { z } from 'zod';
import {
	FREELANCE_RATE_TYPES,
	FREELANCE_WAGE_STATUSES,
	LEAVE_ATTENDANCE_STATUSES,
	REQUEST_STATUSES,
	TASK_STATUSES,
	WORK_REPORT_PERIOD_TYPES,
} from '@drizzle/schemas/human-resource.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { attendanceViewSchema } from './attendance-response.contract';
import { employeePersonRefSchema } from './employee-response.contract';

/**
 * Response bodies of the employee portal (`/human-resources/me`). They are the
 * caller's own records: the same shapes HR sees, restricted to one employee.
 * Ids are prefixed `HrPortal` so the portal views never collide with the HR
 * screens' schemas.
 */

const requestStatus = z.enum(REQUEST_STATUSES).describe('submitted, approved, rejected or cancelled');

/** `data` of `GET /human-resources/me/access`. */
export const hrPortalAccessSchema = z.object({
	organizations: z
		.array(
			z.object({
				organizationId: z.string(),
				employeeId: docId(),
				employeeCode: z.string(),
				fullName: z.string(),
			}),
		)
		.describe('Organizations where the caller has an employee record; empty means the portal must refuse the sign-in'),
});

/** `data` of `GET /human-resources/me/context`. */
export const hrPortalContextSchema = z
	.object({
		employeeId: docId(),
		employeeCode: z.string(),
		fullName: z.string(),
		organizationId: z.string().describe('The organization the request acts in'),
		organizations: z
			.array(
				z.object({
					organizationId: z.string(),
					employeeId: docId(),
					employeeCode: z.string(),
					fullName: z.string(),
				}),
			)
			.describe('Every organization where the caller has an employee record (portal-usable organizations)'),
		placement: z.enum(['office', 'field']).describe('Office or field; decides the "today" card'),
		employmentType: z.string().describe('`freelance` hides leave, overtime, schedule and payslips'),
		activeTaskProjects: z
			.array(z.object({ id: docId(), code: z.string(), title: z.string() }))
			.describe('Active projects where the caller holds an open task (today\'s field work; unlocks the advance menu)'),
	})
	.meta({ id: 'HrPortalContext' });

/** `data` of the profile routes: editable fields plus the read-only HR facts. */
export const hrPortalProfileSchema = z
	.object({
		id: docId(),
		employeeCode: z.string(),
		fullName: z.string(),
		nickname: z.string().nullable().describe('Editable by the employee'),
		email: z.string().nullable().describe('Read-only: HR owns it'),
		phone: z.string().nullable().describe('Editable by the employee'),
		employmentStatus: z.string(),
		employmentType: z.string(),
		workType: z.string(),
		hireDate: docDate().nullable(),
		photoUrl: z.string().nullable().describe('Reserved: the service always answers `null` for now'),
		address: z
			.object({
				addressLine: z.string(),
				villageId: docId().nullable(),
				postalCode: z.string().nullable(),
			})
			.nullable()
			.describe('The primary residence address; `null` when none was entered'),
	})
	.meta({ id: 'HrPortalProfile' });

/** `data` of the today routes: today's attendance row, if any. */
export const hrPortalTodaySchema = z
	.object({
		date: docDate("Today's business date"),
		record: attendanceViewSchema.extend({ id: docId() }).nullable().describe('`null` before the first check-in'),
	})
	.meta({ id: 'HrPortalToday' });

/** One row of the caller's attendance history. */
export const hrPortalAttendanceRowSchema = attendanceViewSchema
	.extend({ id: docId(), attendanceDate: docDate() })
	.meta({ id: 'HrPortalAttendanceRow' });

/** A leave type the caller may request. */
export const hrPortalLeaveTypeSchema = z
	.object({
		id: docId(),
		code: z.string(),
		name: z.string(),
		attendanceStatus: z.enum(LEAVE_ATTENDANCE_STATUSES).describe('The attendance status the approved days are written with'),
		usesQuota: z.boolean().describe('Whether requests count against the annual quota'),
		annualQuotaDays: z.number().int(),
		isPaid: z.boolean().describe('`false` is unpaid leave, which may be deducted from pay'),
		isActive: z.boolean(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'HrPortalLeaveType' });

/** One leave balance of the caller for the current year. */
export const hrPortalLeaveBalanceSchema = z
	.object({
		leaveType: z.object({ id: docId(), code: z.string(), name: z.string(), annualQuotaDays: z.number().int() }),
		year: z.number().int(),
		approved: z.number().int().describe('Days of approved requests this year'),
		pending: z.number().int().describe('Days of submitted requests, which count against the quota'),
		remaining: z.number().int(),
	})
	.meta({ id: 'HrPortalLeaveBalance' });

/** A leave request of the caller. */
export const hrPortalLeaveSchema = z
	.object({
		id: docId(),
		employeeId: docId(),
		leaveTypeId: docId(),
		startDate: docDate(),
		endDate: docDate(),
		days: z.number().int().describe('Days counted: the range without Sundays'),
		reason: z.string().nullable(),
		status: requestStatus,
		recordedBy: docUserId().nullable(),
		decidedBy: docUserId().nullable(),
		decidedAt: docTimestamp().nullable(),
		decisionNote: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		employee: employeePersonRefSchema.nullable(),
		leaveType: z.object({ id: docId(), code: z.string(), name: z.string() }).nullable(),
		attachments: z.array(z.object({ documentId: docId(), fileId: docId(), fileName: z.string() })).describe('U-20: files attached to the request (a sick leave carries the doctor letter)'),
	})
	.meta({ id: 'HrPortalLeave' });

/** An overtime record of the caller. */
export const hrPortalOvertimeSchema = z
	.object({
		id: docId(),
		employeeId: docId(),
		workDate: docDate(),
		startTime: z.string().nullable().describe('U-21: start, `HH:MM`, when HR recorded the times'),
		endTime: z.string().nullable().describe('U-21: end, `HH:MM`'),
		hours: z.string().describe('Decimal string, e.g. `1.50`'),
		reason: z.string().nullable(),
		status: requestStatus,
		recordedBy: docUserId().nullable(),
		decidedBy: docUserId().nullable(),
		decidedAt: docTimestamp().nullable(),
		decisionNote: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		employee: employeePersonRefSchema.nullable(),
	})
	.meta({ id: 'HrPortalOvertime' });

/** A task HR assigned to the caller. */
export const hrPortalTaskSchema = z
	.object({
		id: docId(),
		employeeId: docId(),
		title: z.string(),
		description: z.string().nullable(),
		dueDate: docDate().nullable(),
		status: z.enum(TASK_STATUSES),
		doneAt: docTimestamp().nullable(),
		createdBy: docUserId().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		employee: employeePersonRefSchema.nullable().describe('Always `null` in the portal'),
	})
	.meta({ id: 'HrPortalTask' });

/** A photo of a daily work report. */
const workReportPhotoSchema = z
	.object({
		id: docId(),
		workReportId: docId(),
		storageKey: z.string().describe('Storage key of the object (not a URL); use `url` to open the photo'),
		fileName: z.string(),
		contentType: z.string(),
		sizeBytes: z.number().int(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		url: z.string().describe('Short-lived presigned URL of the photo'),
	})
	.meta({ id: 'HrPortalWorkReportPhoto' });

/** A daily work report of the caller. */
export const hrPortalWorkReportSchema = z
	.object({
		id: docId(),
		organizationId: z.string().nullable(),
		employeeId: docId(),
		reportDate: docDate(),
		workDone: z.string(),
		projectId: docId('Project worked on').nullable(),
		taskId: docId('Project task worked on; only with a project').nullable(),
		hoursWorked: z.string().describe('Decimal string, e.g. `7.50`'),
		obstacles: z.string().nullable(),
		planTomorrow: z.string().nullable(),
		submittedAt: docTimestamp(),
		isLate: z.boolean().describe('Filed after its own day (a catch-up)'),
		recordedBy: docUserId().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		photos: z.array(workReportPhotoSchema),
	})
	.meta({ id: 'HrPortalWorkReport' });

/** One working day with the status of its daily report. */
export const hrPortalWorkReportDaySchema = z
	.object({
		date: docDate(),
		status: z.enum(['filed', 'catchUp', 'missing', 'leave']).describe('`filed`, `catchUp` (missing but still fileable), `missing` (for good) or `leave`'),
		report: hrPortalWorkReportSchema.nullable().describe('`null` unless `status` is `filed`'),
	})
	.meta({ id: 'HrPortalWorkReportDay' });

/** A weekly or monthly report of the caller. */
export const hrPortalWorkReportPeriodSchema = z
	.object({
		employee: z.object({
			id: docId(),
			employeeCode: z.string(),
			fullName: z.string(),
			placement: z.string(),
			employmentType: z.string(),
		}),
		periodType: z.enum(WORK_REPORT_PERIOD_TYPES),
		start: docDate(),
		end: docDate(),
		figures: z
			.object({
				workingDays: z.number().int(),
				filed: z.number().int(),
				missing: z.number().int(),
				late: z.number().int(),
				hours: z.number(),
				attendanceDays: z.number().int(),
				leaveDays: z.number().int(),
				overtimeHours: z.number(),
				tasksDone: z.number().int(),
				projectTasksDone: z.number().int(),
			})
			.describe('Computed when read; nothing here is stored'),
		days: z.array(hrPortalWorkReportDaySchema),
		review: z
			.object({
				id: docId(),
				organizationId: z.string().nullable(),
				employeeId: docId(),
				periodType: z.enum(WORK_REPORT_PERIOD_TYPES),
				periodStart: docDate(),
				periodEnd: docDate(),
				employeeSummary: z.string().nullable(),
				employeePlan: z.string().nullable(),
				scoreAttendance: z.number().int().nullable().describe('Owner score 1 to 5'),
				scoreTimeliness: z.number().int().nullable().describe('Owner score 1 to 5'),
				scoreQuality: z.number().int().nullable().describe('Owner score 1 to 5'),
				scoreCompleteness: z.number().int().nullable().describe('Owner score 1 to 5'),
				reviewerComment: z.string().nullable(),
				reviewedBy: docUserId().nullable(),
				reviewedAt: docTimestamp().nullable(),
				createdAt: docTimestamp(),
				updatedAt: docTimestamp(),
				deletedAt: docTimestamp().nullable(),
			})
			.nullable()
			.describe('The employee\'s summary and the owner\'s scores; `null` until either exists'),
	})
	.meta({ id: 'HrPortalWorkReportPeriod' });

/** A freelance wage of the caller with its paid days. */
export const hrPortalFreelanceWageSchema = z
	.object({
		id: docId(),
		organizationId: z.string().nullable(),
		employeeId: docId(),
		employeeName: z.string(),
		rateType: z.enum(FREELANCE_RATE_TYPES),
		periodFrom: docDate().nullable().describe('First day of a daily wage; `null` for a lump sum'),
		periodTo: docDate().nullable().describe('Last day of a daily wage; `null` for a lump sum'),
		validDays: z.number().int(),
		dailyRate: docMoney('Daily rate in IDR minor units; `null` for a lump sum').nullable(),
		projectId: docId().nullable().describe('Project of a lump-sum job'),
		description: z.string().nullable().describe('Description of a lump-sum job'),
		amount: docMoney('Wage in IDR minor units'),
		status: z.enum(FREELANCE_WAGE_STATUSES).describe('`recorded`, `paid` or `void`'),
		journalEntryId: docId().nullable(),
		paymentId: docId().nullable(),
		paidAt: docTimestamp().nullable(),
		voidedBy: docUserId().nullable(),
		voidedAt: docTimestamp().nullable(),
		voidReason: z.string().nullable(),
		createdBy: docUserId().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		days: z
			.array(z.object({ workDate: docDate(), amount: docMoney('Amount of the day in IDR minor units'), projectCodes: z.string().describe('Comma-separated project codes of that day') }))
			.describe('The paid days of a daily wage; empty for a lump sum'),
	})
	.meta({ id: 'HrPortalFreelanceWage' });
