import { z } from 'zod';
import { FREELANCE_RATE_TYPES, FREELANCE_WAGE_STATUSES } from '@drizzle/schemas/human-resource.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the freelance pay routes as `/docs` publishes them.
 * Money is IDR minor units.
 *
 * @remarks
 * They describe what the services return. The controller checks each against
 * the service's return type with `AssertDoc<DocFits<.>>`.
 */

/** A wage as the recap lists it under an employee. */
export const freelanceWageBriefSchema = z
	.object({
		id: docId('Wage id'),
		rateType: z.enum(FREELANCE_RATE_TYPES),
		status: z.enum(FREELANCE_WAGE_STATUSES).describe('`paid` is the normal state after paying; `void` after a void; `recorded` only while a payment is in flight'),
		amount: docMoney(),
		validDays: z.number().int(),
		periodFrom: docDate().nullable(),
		periodTo: docDate().nullable(),
		projectId: docId('Project of a lump-sum job').nullable(),
		description: z.string().nullable(),
		paymentId: docId('Disbursement that paid it').nullable(),
		paidAt: docTimestamp().nullable(),
		voidReason: z.string().nullable(),
	})
	.meta({ id: 'FreelanceWageBrief' })
	.describe('A freelance wage of the period, as the recap lists it');

/** One checked-in day of a freelancer. */
export const freelancePayDaySchema = z
	.object({
		date: docDate(),
		projects: z.array(z.string()).describe('Codes of the projects checked in that day, sorted'),
		projectIds: z.array(docId()).describe('Project ids in the same order as `projects`'),
		reported: z.boolean().describe('The employee also filed the daily report that day'),
		paid: z.boolean().describe('A live wage already paid this day'),
	})
	.describe('A day with an accepted site check-in');

/** One freelance employee of the recap. */
export const freelancePayRowSchema = z
	.object({
		employeeId: docId(),
		employeeCode: z.string(),
		name: z.string(),
		employmentStatus: z.string(),
		rateType: z.enum(FREELANCE_RATE_TYPES).nullable().describe('`daily`: rate x valid days; `lump_sum`: paid per job; null when not set'),
		dailyRate: docMoney('Rate per valid day (daily freelancers)').nullable(),
		checkInDays: z.number().int().describe('Distinct days with an accepted site check-in (inside the radius)'),
		validDays: z.number().int().describe('Check-in days that also have a daily report: the days that count for pay'),
		amount: docMoney('validDays x dailyRate; null for a lump-sum freelancer').nullable(),
		paidDays: z.number().int().describe('Valid days a live wage already paid'),
		unpaidDays: z.number().int().describe('Valid days still to pay'),
		unpaidAmount: docMoney('unpaidDays x dailyRate; null for a lump-sum freelancer').nullable(),
		days: z.array(freelancePayDaySchema),
		wages: z.array(freelanceWageBriefSchema).describe('Wages touching the period, voided ones included, newest first'),
	})
	.meta({ id: 'FreelancePayRow' })
	.describe('Working days and amount due of one freelance employee in the period');

/** `data` of `GET /human-resources/freelance-pay`. */
export const freelancePaySummarySchema = z
	.object({
		from: docDate(),
		to: docDate(),
		reportsRequired: z.boolean().describe('A day needs the daily report to count; always true'),
		rows: z.array(freelancePayRowSchema),
		totalAmount: docMoney('Sum of `amount` over the daily freelancers'),
		totalUnpaid: docMoney('Sum of `unpaidAmount`: what is still to pay'),
	})
	.describe('The freelance pay recap of a period');

/** `data` of the freelance wage routes: a wage with the days it paid. */
export const freelanceWageViewSchema = z
	.object({
		id: docId('Wage id'),
		organizationId: z.string().nullable(),
		employeeId: docId(),
		employeeName: z.string().describe('Employee name when the wage was paid'),
		rateType: z.enum(FREELANCE_RATE_TYPES),
		periodFrom: docDate('Daily wage: first day of the recap period').nullable(),
		periodTo: docDate('Daily wage: last day of the recap period').nullable(),
		validDays: z.number().int().describe('Days paid; 0 for a lump sum'),
		dailyRate: docMoney('Rate per day at the time of payment (daily wage)').nullable(),
		projectId: docId('Project of the job (lump sum)').nullable(),
		description: z.string().nullable().describe('Job description of a lump sum, or the payment notes of a daily wage'),
		amount: docMoney(),
		status: z.enum(FREELANCE_WAGE_STATUSES).describe('`paid` after paying; `void` after a void; corrections never delete'),
		journalEntryId: docId('Accrual journal').nullable(),
		paymentId: docId('Disbursement that paid it').nullable(),
		paidAt: docTimestamp().nullable(),
		voidedBy: docUserId().nullable(),
		voidedAt: docTimestamp().nullable(),
		voidReason: z.string().nullable(),
		createdBy: docUserId().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		days: z
			.array(z.object({ workDate: docDate(), amount: docMoney('Paid for this day'), projectCodes: z.string().describe('Comma-separated project codes of that day') }))
			.describe('The days a daily wage paid; empty for a lump sum; a voided wage keeps the days it covered'),
	})
	.meta({ id: 'FreelanceWageView' })
	.describe('A freelance wage with its paid days');
