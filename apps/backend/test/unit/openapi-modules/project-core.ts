import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 12a: projects, warranties and the field-employee project portal. */
export const projectCore: TOpenApiModule = {
	name: 'project-core',
	load: async () => {
		const { ProjectController } = await import('../../../src/app/project/controllers/project.controller');
		const { WarrantyController } = await import('../../../src/app/project/controllers/warranty.controller');
		const { PortalProjectController } = await import('../../../src/app/project/controllers/portal-project.controller');
		const { ProjectCodeNumberingController } = await import('../../../src/app/project/controllers/code-numbering.controller');
		return [
			ProjectController.plugin(),
			WarrantyController.plugin(),
			PortalProjectController.plugin(),
			ProjectCodeNumberingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: ['post /projects/{id}/close', 'post /projects/{id}/basts/{handoverId}/cancel', 'post /projects/{id}/sites/{siteId}/default'],
};
