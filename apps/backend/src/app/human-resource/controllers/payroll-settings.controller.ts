import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { container } from 'tsyringe';
import { PAYROLL_DEDUCTION_SERVICE_TOKEN, PAYROLL_SCHEDULE_SERVICE_TOKEN, PAYROLL_STATUTORY_SERVICE_TOKEN } from '../constants/di';
import {
	payrollDeductionSchema,
	payrollSettingsSchema,
	payrollStatutorySchema,
	type TPayrollDeductionSettings,
	type TPayrollSettings,
	type TPayrollStatutory,
} from '../contracts/payroll-settings.contract';
import { payrollDeductionSettingsSchema, payrollPaydaySchema, payrollStatutorySettingsSchema } from '../contracts/payroll-settings-response.contract';

/** `/docs` must match what the payroll settings services return. */
export type TPayrollSettingsDocs = [
	AssertDoc<DocFits<TPayrollSettings, typeof payrollPaydaySchema>>,
	AssertDoc<DocFits<TPayrollStatutory, typeof payrollStatutorySettingsSchema>>,
	AssertDoc<DocFits<TPayrollDeductionSettings, typeof payrollDeductionSettingsSchema>>,
];

/**
 * Payroll settings (`/settings/payroll`, ERP-0120): the company-wide payday
 * of the daily draft run. Application administrators only (grill-me Q31),
 * read and write alike - `adminOrErpGuard` with `appAdminOnly`.
 */
export class PayrollSettingsController {
	static plugin() {
		const service = container.resolve(PAYROLL_SCHEDULE_SERVICE_TOKEN);
		const statutory = container.resolve(PAYROLL_STATUTORY_SERVICE_TOKEN);
		const deductions = container.resolve(PAYROLL_DEDUCTION_SERVICE_TOKEN);
		const appAdminOnly = { appAdminOnly: true } as const;
		// B-39 (PG-1): the owner sets the deductions (`payroll:approve`); application admins too.
		const payrollOwner = { permission: ['payroll:approve'] } as const;

		return domainPlugin({ name: 'hr-payroll-settings', prefix: '/human-resources/payroll-settings', tags: ['Human Resource'], guards: 'admin-or-erp' })
			.get('', async () => ok(await service.get()), {
				adminOrErp: appAdminOnly,
				detail: routeDoc({
					summary: 'Show the payday',
					description:
						'The company-wide payday of the daily draft run and the next run date. On the payday the run drafts the month’s salary summaries for every employee and notifies the holders of `payroll:approve`; approval stays manual. Application admins only.',
					response: payrollPaydaySchema,
				}),
			})
			.put('', async ({ body, erp }) => ok(await service.save(erp.session.user.id, payrollSettingsSchema.parse(body))), {
				adminOrErp: appAdminOnly,
				detail: routeDoc({
					summary: 'Set the payday',
					description: 'Sets the day of the month (1-31; a shorter month uses its last day) of the daily draft run, or turns the run off with `null`. Returns the new setting with the next run date. Application admins only.',
					body: payrollSettingsSchema,
					response: payrollPaydaySchema,
				}),
			})
			.get('/statutory', async () => ok(await statutory.get()), {
				adminOrErp: appAdminOnly,
				detail: routeDoc({
					summary: 'Show the PPh 21 and BPJS settings',
					description: 'The company-wide statutory payroll toggles and parameters (ERP-0138). Everything is off until switched on. Application admins only.',
					response: payrollStatutorySettingsSchema,
				}),
			})
			.put(
				'/statutory',
				async ({ body, erp }) => ok(await statutory.save(erp.session.user.id, payrollStatutorySchema.parse(body))),
				{
					adminOrErp: appAdminOnly,
					detail: routeDoc({
						summary: 'Set the PPh 21 and BPJS settings',
						description:
							'Replaces the statutory toggles and parameters: PPh 21, BPJS Kesehatan and Ketenagakerjaan, the JKK rate and the wage caps. Draft summaries pick them up when recalculated. Calculating BPJS Ketenagakerjaan needs the JP wage cap. Application admins only.',
						body: payrollStatutorySchema,
						response: payrollStatutorySettingsSchema,
					}),
				},
			)
			.get('/deductions', async () => ok(await deductions.get()), {
				adminOrErp: payrollOwner,
				detail: routeDoc({
					summary: 'Show the attendance deduction and overtime settings',
					description:
						'Which attendance deductions apply to the salary drafts (absence, unpaid leave, lateness, pro rata), the late tolerance and amount, overtime pay, and the leave types treated as unpaid (B-39). Application admins pass; a member needs the permission.',
					permission: ['payroll:approve'],
					response: payrollDeductionSettingsSchema,
				}),
			})
			.put(
				'/deductions',
				async ({ body, erp }) => ok(await deductions.save(erp.session.user.id, payrollDeductionSchema.parse(body))),
				{
					adminOrErp: payrollOwner,
					detail: routeDoc({
						summary: 'Set the attendance deduction and overtime settings',
						description:
							'Replaces the deduction toggles, late tolerance and amount, overtime pay settings, and marks exactly the listed leave types as unpaid (every other type becomes paid). Applies the next time the attendance step runs on a month. Application admins pass; a member needs the permission.',
						permission: ['payroll:approve'],
						body: payrollDeductionSchema,
						response: payrollDeductionSettingsSchema,
					}),
				},
			);
	}
}
