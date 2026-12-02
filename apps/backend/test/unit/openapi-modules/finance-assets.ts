import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 10c: finance setup, bank accounts, fixed assets, depreciation, project budgets, cost and financial reports. */
export const financeAssets: TOpenApiModule = {
	name: 'finance-assets',
	load: async () => {
		const { FinanceSetupController } = await import('../../../src/app/finance/controllers/finance-setup.controller');
		const { EmployeeBankAccountController } = await import('../../../src/app/finance/controllers/employee-bank-account.controller');
		const { FixedAssetController } = await import('../../../src/app/finance/controllers/fixed-asset.controller');
		const { DepreciationController } = await import('../../../src/app/finance/controllers/depreciation.controller');
		const { ProjectBudgetController } = await import('../../../src/app/finance/controllers/project-budget.controller');
		const { CostReportController } = await import('../../../src/app/finance/controllers/cost-report.controller');
		const { FinancialReportRenderController } = await import('../../../src/app/finance/controllers/financial-report-render.controller');
		return [
			FinanceSetupController.plugin(),
			EmployeeBankAccountController.plugin(),
			FixedAssetController.plugin(),
			DepreciationController.plugin(),
			ProjectBudgetController.plugin(),
			CostReportController.plugin(),
			FinancialReportRenderController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: ['post /finance/project-budgets/{id}/activate'],
};
