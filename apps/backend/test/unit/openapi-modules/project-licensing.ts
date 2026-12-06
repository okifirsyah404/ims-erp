import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 12b: licensing, the license API, leads and the public website API. */
export const projectLicensing: TOpenApiModule = {
	name: 'project-licensing',
	load: async () => {
		const { LicensingController } = await import('../../../src/app/project/controllers/licensing.controller');
		const { LicenseApiController } = await import('../../../src/app/project/controllers/license-api.controller');
		const { LicenseApiKeyController } = await import('../../../src/app/project/controllers/license-api-key.controller');
		const { LeadController } = await import('../../../src/app/project/controllers/lead.controller');
		const { PublicWebsiteController } = await import('../../../src/app/project/controllers/public-website.controller');
		return [
			LicensingController.plugin(),
			LicenseApiController.plugin(),
			LicenseApiKeyController.plugin(),
			LeadController.plugin(),
			PublicWebsiteController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /projects/leads/{id}/convert',
		'post /projects/licenses/applications/{id}/retire',
		'post /projects/licenses/applications/{id}/restore',
		'post /integrations/api-keys/licensing/{apiKeyId}/revoke',
		'post /projects/licenses/{id}/activate',
		'post /projects/licenses/{id}/reactivate',
		'post /projects/licenses/{id}/renew',
		'post /projects/licenses/{id}/activations/{activationId}/release',
	],
};
