import { z } from 'zod';
import { PLACEMENTS, WORK_REPORT_PERIOD_TYPES } from '@drizzle/schemas/human-resource.schema';
import { docDate, docEnum, docId, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the HR / owner work report routes as `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns (drizzle rows, JSON-encoded: dates
 * as ISO strings). The controller checks each against the service's return
 * type with `AssertDoc<DocFits<.>>`. Nothing here validates a response.
 */

/** A photo of a daily report. */
export const workReportPhotoRowSchema = z
	.object({
		id: docId('Photo id'),
		workReportId: docId(),
		storageKey: z.string().describe('Object storage key of the photo (internal); use `url` to view it'),
		fileName: z.string(),
		contentType: z.string().describe('`image/jpeg`, `image/png` or `image/webp`'),
		sizeBytes: z.number().int(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		url: z.string().describe('Short-lived link to view the photo'),
	})
	.meta({ id: 'WorkReportPhoto' })
	.describe('A photo attached to a daily work report');

/** A daily work report with its photos. */
export const workReportViewSchema = z
	.object({
		id: docId('Daily report id'),
		organizationId: z.string().nullable().describe('Organization of the employee; null for a company-level employee'),
		employeeId: docId(),
		reportDate: docDate('Day the report is about'),
		workDone: z.string(),
		projectId: docId('Project worked on').nullable(),
		taskId: docId('Project task worked on').nullable(),
		hoursWorked: z.string().describe('Hours as a decimal string with two decimals (`7.50`)'),
		obstacles: z.string().nullable(),
		planTomorrow: z.string().nullable(),
		submittedAt: docTimestamp('When the report was filed or last saved'),
		isLate: z.boolean().describe('Filed after its day (caught up within the two-day window)'),
		recordedBy: docUserId('User who filed it').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		photos: z.array(workReportPhotoRowSchema),
	})
	.meta({ id: 'WorkReportView' })
	.describe('A daily work report with its photos');

/** The stored half of a weekly or monthly report: the employee’s summary and the owner’s scores. */
export const workReportReviewRowSchema = z
	.object({
		id: docId('Review id'),
		organizationId: z.string().nullable(),
		employeeId: docId(),
		periodType: z.enum(WORK_REPORT_PERIOD_TYPES),
		periodStart: docDate(),
		periodEnd: docDate(),
		employeeSummary: z.string().nullable().describe('The employee’s own summary of the period'),
		employeePlan: z.string().nullable().describe('The employee’s plan for the next period'),
		scoreAttendance: z.number().int().nullable().describe('Owner’s score, 1 to 5'),
		scoreTimeliness: z.number().int().nullable().describe('Owner’s score, 1 to 5'),
		scoreQuality: z.number().int().nullable().describe('Owner’s score, 1 to 5'),
		scoreCompleteness: z.number().int().nullable().describe('Owner’s score, 1 to 5'),
		reviewerComment: z.string().nullable(),
		reviewedBy: docUserId('The owner who scored the period').nullable(),
		reviewedAt: docTimestamp().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'WorkReportReview' })
	.describe('The employee’s summary and the owner’s scores of a weekly or monthly report');

/** One working day inside a weekly or monthly report. */
export const workReportDaySchema = z
	.object({
		date: docDate(),
		status: z.enum(['filed', 'catchUp', 'missing', 'leave']).describe('`filed`; `catchUp` = missing but still within the two-day window; `missing` for good; `leave` = on approved leave'),
		report: workReportViewSchema.nullable().describe('The daily report; null unless `filed`'),
	})
	.meta({ id: 'WorkReportDay' })
	.describe('A working day and its daily report');

/** `data` of `GET /human-resources/work-reports/employees/:id` and of the review: one employee’s weekly or monthly report. */
export const workReportPeriodSchema = z
	.object({
		employee: z.object({
			id: docId(),
			employeeCode: z.string(),
			fullName: z.string(),
			placement: docEnum(PLACEMENTS, 'Where the employee works by default'),
			employmentType: z.string(),
		}),
		periodType: z.enum(WORK_REPORT_PERIOD_TYPES),
		start: docDate('First day of the week or month'),
		end: docDate('Last day of the week or month'),
		figures: z
			.object({
				workingDays: z.number().int().describe('Scheduled working days (Sundays and leave days excluded)'),
				filed: z.number().int().describe('Daily reports filed'),
				missing: z.number().int().describe('Working days without a report (including those still catchable)'),
				late: z.number().int().describe('Reports filed late'),
				hours: z.number().describe('Hours worked, summed over the daily reports'),
				attendanceDays: z.number().int().describe('Days present'),
				leaveDays: z.number().int(),
				overtimeHours: z.number().describe('Approved overtime hours'),
				tasksDone: z.number().int().describe('Employee tasks (no project) the employee had done in the period'),
				projectTasksDone: z.number().int().describe('Project tasks assigned to the employee that were done in the period'),
			})
			.describe('Figures computed when the report is read'),
		days: z.array(workReportDaySchema),
		review: workReportReviewRowSchema.nullable().describe('Null until the employee or the owner saved something'),
	})
	.meta({ id: 'WorkReportPeriod' })
	.describe('A weekly or monthly work report of one employee');

/** One row of `GET /human-resources/work-reports`. */
export const workReportRecapRowSchema = z
	.object({
		employeeId: docId(),
		employeeCode: z.string(),
		fullName: z.string(),
		placement: docEnum(PLACEMENTS),
		employmentType: z.string(),
		filed: z.number().int().describe('Daily reports filed in the period'),
		late: z.number().int().describe('Of those, filed late'),
		missingDates: z.array(docDate()).describe('Working days without a report and not on leave'),
		workingDays: z.number().int().describe('U-22: working days of the period so far, leave days left out'),
		lastScore: z.number().nullable().describe('U-22: average of the four scores of the latest review (one decimal); null when never scored'),
	})
	.meta({ id: 'WorkReportRecapRow' })
	.describe('What one active employee filed and which days are missing');
