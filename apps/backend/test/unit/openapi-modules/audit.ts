import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 20b: the audit trail. */
export const audit: TOpenApiModule = {
	name: 'audit',
	load: async () => {
		const { AuditController } = await import('../../../src/app/audit/controllers/audit.controller');
		return [
			AuditController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [],
};
