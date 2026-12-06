import { z } from 'zod';
import { SALARY_STATUSES } from '@drizzle/schemas/human-resource.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the salary summary and salary period routes as `/docs`
 * publishes them. Money is IDR minor units.
 *
 * @remarks
 * They describe what the service returns (drizzle rows, JSON-encoded: dates
 * as ISO strings). The controller checks each against the service's return
 * type with `AssertDoc<DocFits<.>>`. Nothing here validates a response.
 */

/** The columns a salary summary row carries, whether `overtimeHours` is the stored text or the figure the period list computes. */
const salaryRecordFields = {
	id: docId('Salary summary id'),
	period: z.string().describe('Payroll month, `YYYY-MM`'),
	employeeId: docId(),
	employeeName: z.string().describe('Employee name when the summary was written'),
	baseSalary: docMoney(),
	allowances: docMoney(),
	overtimePay: docMoney('Overtime pay; computed from approved overtime when the attendance step ran, otherwise entered'),
	bonus: docMoney(),
	deductions: docMoney('Total deductions: the four attendance deductions below plus any other deduction'),
	absenceDeduction: docMoney('Part of `deductions`: unexcused absence'),
	unpaidLeaveDeduction: docMoney('Part of `deductions`: unpaid leave'),
	lateDeduction: docMoney('Part of `deductions`: lateness'),
	prorateDeduction: docMoney('Part of `deductions`: pro rata for a partial month'),
	workingDays: z.number().int().describe('Scheduled working days of the month; 0 until the attendance step ran'),
	absentDays: z.number().int(),
	unpaidLeaveDays: z.number().int(),
	lateCount: z.number().int(),
	fieldDays: z.number().int().describe('Days with a verified project site check-in'),
	pph21Amount: docMoney('PPh 21 withheld; negative only on an annual refund'),
	bpjsEmployeeAmount: docMoney('BPJS contributions withheld from the employee'),
	bpjsCompanyAmount: docMoney('BPJS contributions the company pays on top'),
	pensionEmployeeAmount: docMoney('JP (pension) part of the employee’s BPJS'),
	taxableGross: docMoney('Gross income PPh 21 was computed on'),
	ptkpStatus: z.string().nullable().describe('PTKP status used for PPh 21, for example `TK/0`'),
	terRate: z.string().nullable().describe('TER rate in percent as a decimal string; null when PPh 21 is not computed'),
	taxMethod: z.enum(['ter', 'annual']).nullable().describe('`ter` monthly rate, `annual` for the last tax month; null when not computed'),
	journalEntryId: docId('Payroll journal posted on approval').nullable(),
	netPay: docMoney('Base + allowances + overtime + bonus - deductions - PPh 21 - employee BPJS'),
	notes: z.string().nullable(),
	status: z.enum(SALARY_STATUSES).describe('`draft` is editable; `approved` is locked with the month'),
	approvedBy: docUserId('Owner who approved the month').nullable(),
	approvedAt: docTimestamp().nullable(),
	createdBy: docUserId('User who drafted it; null for the payday run').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
};

/** `data` of `PUT /human-resources/salary-records`: the saved draft as stored. */
export const salaryRecordSchema = z
	.object({ ...salaryRecordFields, overtimeHours: z.string().describe('Approved overtime hours behind `overtimePay`, a decimal string') })
	.meta({ id: 'SalaryRecord' })
	.describe('A monthly salary summary of one employee');

/** One row of a month in `GET /human-resources/salary-records` (and the other month actions). */
export const salaryRecordRowSchema = z
	.object({
		...salaryRecordFields,
		overtimeHours: z.number().describe('Overtime hours: the stored hours once the attendance step ran, otherwise the live approved hours'),
		items: z
			.array(z.object({ id: docId(), kind: z.enum(['allowance', 'deduction']), category: z.string(), description: z.string().nullable(), amount: z.number().int() }))
			.describe('U-23 (RU-18): itemised allowances and other deductions, printed on the payslip'),
	})
	.meta({ id: 'SalaryRecordRow' })
	.describe('A monthly salary summary as the month view lists it');

/** `data` of every month-level salary route: the month with totals. */
export const salaryMonthSchema = z
	.object({
		period: z.string().describe('Payroll month, `YYYY-MM`'),
		rows: z.array(salaryRecordRowSchema),
		totals: z
			.object({
				baseSalary: docMoney(),
				allowances: docMoney(),
				overtimePay: docMoney(),
				bonus: docMoney(),
				deductions: docMoney(),
				pph21Amount: docMoney(),
				bpjsEmployeeAmount: docMoney(),
				bpjsCompanyAmount: docMoney(),
				netPay: docMoney(),
			})
			.describe('Sums over `rows`'),
		state: z.enum(['empty', 'draft', 'approved']).describe('`empty` no summaries; `draft` something is still to approve; `approved` all locked'),
	})
	.meta({ id: 'SalaryMonth' })
	.describe('The salary summaries of a month with their totals');

/** `data` of `POST /human-resources/salary-records/import`. */
export const salaryImportResultSchema = z
	.object({
		imported: z.number().int().describe('Rows saved as drafts; 0 when any row has an error (all rows or none)'),
		errors: z
			.array(
				z.object({
					row: z.number().int().describe('Row number in the sheet'),
					code: z.string().describe('Error code, for example `employeeUnknown`, `employeeAmbiguous`, `amountInvalid`, `duplicate`, `salaryLocked`, `netNegative`'),
					value: z.string().describe('The cell text that caused it'),
				}),
			)
			.describe('Every wrong row; empty on success'),
	})
	.describe('Outcome of an all-or-nothing salary import');

/** `data` of the salary period routes: one effective-dated salary agreement. */
export const salaryPeriodViewSchema = z
	.object({
		id: docId('Salary period id'),
		employeeId: docId(),
		baseSalary: docMoney(),
		fixedAllowances: docMoney(),
		overtimeHourlyRate: docMoney().nullable().describe('U-21 (RU-16): the employee\'s own overtime rate per hour; null = the company rate or the formula'),
		currencyCode: z.string().describe('Always `IDR`'),
		effectiveFrom: docDate('First day the amounts apply'),
		effectiveTo: docDate('Last day they apply; null while it is the active period').nullable(),
		isActive: z.boolean().describe('Only the latest period is active; only the active one can be edited'),
	})
	.meta({ id: 'SalaryPeriod' })
	.describe('An effective-dated salary period of an employee');
