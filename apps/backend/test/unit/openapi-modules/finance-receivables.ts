import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 10b: receivables, expenses, employee advances and the employee portal. */
export const financeReceivables: TOpenApiModule = {
	name: 'finance-receivables',
	load: async () => {
		const { ReceivablesController } = await import('../../../src/app/finance/controllers/receivables.controller');
		const { ExpenseController } = await import('../../../src/app/finance/controllers/expense.controller');
		const { EmployeeAdvanceController } = await import('../../../src/app/finance/controllers/employee-advance.controller');
		const { EmployeePortalFinanceController } = await import('../../../src/app/finance/controllers/employee-portal-finance.controller');
		return [
			ReceivablesController.plugin(),
			ExpenseController.plugin(),
			EmployeeAdvanceController.plugin(),
			EmployeePortalFinanceController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /finance/credit-memos/{id}/apply',
		'post /finance/ar/{invoiceId}/write-off/cancel',
		'post /finance/ar/{invoiceId}/write-off/approve',
		'post /finance/expenses/{id}/submit',
		'post /finance/expenses/{id}/approve',
		'post /finance/expenses/{id}/reject',
		'post /finance/expenses/{id}/cancel',
		'post /finance/advances/{id}/submit',
		'post /finance/advances/{id}/approve',
		'post /finance/advances/{id}/cancel',
		'post /finance/settlements/{id}/submit',
		'post /finance/settlements/{id}/approve',
		'post /finance/settlements/{id}/reject',
		'post /finance/settlements/{id}/cancel',
		'post /finance/me/advances/{id}/cancel',
		'post /finance/me/settlements/{id}/cancel',
		'post /finance/me/claims/{id}/cancel',
	],
};
