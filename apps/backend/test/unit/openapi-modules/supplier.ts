import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 9: suppliers. */
export const supplier: TOpenApiModule = {
	name: 'supplier',
	load: async () => {
		const { SupplierController } = await import('../../../src/app/supplier/controllers/supplier.controller');
		const { SupplierCodeNumberingController } = await import('../../../src/app/supplier/controllers/code-numbering.controller');
		return [
			SupplierController.plugin(),
			SupplierCodeNumberingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: ['post /suppliers/companies/{id}/activate', 'post /suppliers/companies/{id}/deactivate'],
};
