import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 22a: investors (admin) and profit sharing. */
export const investorAdmin: TOpenApiModule = {
	name: 'investor-admin',
	load: async () => {
		const { InvestorAdminController } = await import('../../../src/app/investor/controllers/investor-admin.controller');
		const { ProfitSharingController } = await import('../../../src/app/investor/controllers/profit-sharing.controller');
		return [
			InvestorAdminController.plugin(),
			ProfitSharingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /investors/{id}/activate',
		'post /investors/{id}/invitation',
		'post /investors/profit-sharing/periods/{id}/recalculate',
		'post /investors/profit-sharing/periods/{id}/approve',
		'post /investors/profit-sharing/periods/{id}/publish',
		'post /investors/project-settlements/{id}/approve',
		'post /investors/reports/{id}/publish',
		'post /investors/reports/{id}/withdraw',
	],
};
