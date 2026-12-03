import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 22b: the investor portal. */
export const investorPortal: TOpenApiModule = {
	name: 'investor-portal',
	load: async () => {
		const { InvestorPortalController } = await import('../../../src/app/investor/controllers/investor-portal.controller');
		return [
			InvestorPortalController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: ['post /investors/portal/v1/me/funds/{id}/cancel'],
};
