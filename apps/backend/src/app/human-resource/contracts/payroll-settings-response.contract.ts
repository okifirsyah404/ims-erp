import { z } from 'zod';
import { docDate, docId, docMoney } from '@http/openapi-fields';

/** Response bodies of the payroll settings routes as `/docs` publishes them (checked against the service return types by the controller). */

/** `data` of `GET|PUT /human-resources/payroll-settings`. */
export const payrollPaydaySchema = z
	.object({
		payDay: z.number().int().nullable().describe('Day of the month (1-31) the draft payroll is created; a shorter month uses its last day; null = the run is off'),
		nextRunDate: docDate('Next payday run (Asia/Jakarta); null when the run is off').nullable(),
	})
	.describe('The payday of the daily draft run');

/** `data` of `GET|PUT /human-resources/payroll-settings/statutory`. */
export const payrollStatutorySettingsSchema = z
	.object({
		pph21Enabled: z.boolean().describe('Withhold PPh 21 on salary summaries'),
		bpjsHealthEnabled: z.boolean().describe('Compute BPJS Kesehatan'),
		bpjsEmploymentEnabled: z.boolean().describe('Compute BPJS Ketenagakerjaan; needs `pensionWageCap`'),
		jkkRate: z.string().describe('JKK percentage by risk class, `0.24` to `1.74`'),
		healthWageCap: docMoney('Wage above which BPJS Kesehatan stops (default Rp12.000.000)'),
		pensionWageCap: docMoney('JP wage cap announced yearly by BPJS; null until finance enters it').nullable(),
	})
	.describe('PPh 21 and BPJS toggles and parameters');

/** `data` of `GET|PUT /human-resources/payroll-settings/deductions`. */
export const payrollDeductionSettingsSchema = z
	.object({
		absenceEnabled: z.boolean().describe('Deduct unexcused absence days'),
		unpaidLeaveEnabled: z.boolean().describe('Deduct unpaid leave days'),
		lateEnabled: z.boolean().describe('Deduct for lateness beyond the tolerance'),
		prorateEnabled: z.boolean().describe('Pro rata the salary of a partial month'),
		lateToleranceMinutes: z.number().int().describe('Minutes of lateness that are not counted'),
		lateDeductionAmount: docMoney('Deducted per late day'),
		overtimePayEnabled: z.boolean().describe('Pay approved overtime in the draft'),
		overtimeHourlyRate: docMoney('Fixed overtime rate per hour; null = statutory (1/173 of the base salary, 1.5x the first hour, 2x after)').nullable(),
		unpaidLeaveTypeIds: z.array(docId()).describe('Leave types treated as unpaid'),
	})
	.describe('Attendance deduction and overtime pay settings');
