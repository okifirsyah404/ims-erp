import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 11: customers, portal accounts and the customer portal. */
export const customer: TOpenApiModule = {
	name: 'customer',
	load: async () => {
		const { CustomerController } = await import('../../../src/app/customer/controllers/customer.controller');
		const { PortalAccountController } = await import('../../../src/app/customer/controllers/portal-account.controller');
		const { PortalAuthController, PortalController } = await import('../../../src/app/customer/controllers/portal.controller');
		const { CustomerCodeNumberingController } = await import('../../../src/app/customer/controllers/code-numbering.controller');
		return [
			CustomerController.plugin(),
			PortalAccountController.plugin(),
			PortalAuthController.plugin(),
			PortalController.plugin(),
			CustomerCodeNumberingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /customers/companies/{id}/activate',
		'post /customers/companies/{id}/deactivate',
		'post /customers/people/{id}/activate',
		'post /customers/people/{id}/deactivate',
		'post /admin/customers/portal-accounts/{id}/resend',
		'post /admin/customers/portal-accounts/{id}/revoke',
		'post /customers/portal/v1/auth/logout',
		'post /customers/portal/v1/account/devices/sign-out-others',
		'post /customers/portal/v1/tickets/{id}/confirm',
	],
};
