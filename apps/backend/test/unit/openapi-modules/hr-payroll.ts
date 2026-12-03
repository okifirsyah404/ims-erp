import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 14b: leave, tasks, work reports, salaries, salary periods, payslips, payroll settings and freelance pay. */
export const hrPayroll: TOpenApiModule = {
	name: 'hr-payroll',
	load: async () => {
		const { LeaveController } = await import('../../../src/app/human-resource/controllers/leave.controller');
		const { TaskController } = await import('../../../src/app/human-resource/controllers/task.controller');
		const { WorkReportController } = await import('../../../src/app/human-resource/controllers/work-report.controller');
		const { SalaryController } = await import('../../../src/app/human-resource/controllers/salary.controller');
		const { SalaryPeriodController } = await import('../../../src/app/human-resource/controllers/salary-period.controller');
		const { PayslipController, MyPayslipController, PayslipRenderController } = await import('../../../src/app/human-resource/controllers/payslip.controller');
		const { PayrollSettingsController } = await import('../../../src/app/human-resource/controllers/payroll-settings.controller');
		const { FreelancePayController } = await import('../../../src/app/human-resource/controllers/freelance-pay.controller');
		return [
			LeaveController.plugin(),
			TaskController.plugin(),
			WorkReportController.plugin(),
			SalaryController.plugin(),
			SalaryPeriodController.plugin(),
			PayslipController.plugin(),
			MyPayslipController.plugin(),
			PayslipRenderController.plugin(),
			PayrollSettingsController.plugin(),
			FreelancePayController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /human-resources/salary-records/generate',
		'post /human-resources/salary-records/recalculate',
		'post /human-resources/salary-records/attendance',
		'post /human-resources/salary-records/approve',
		'post /human-resources/salary-records/{id}/payslip/regenerate',
	],
};
