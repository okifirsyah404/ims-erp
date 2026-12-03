import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 3: tax. */
export const tax: TOpenApiModule = {
	name: 'tax',
	load: async () => {
		const { TaxController } = await import('../../../src/app/tax/controllers/tax.controller');
		const { TaxCodeNumberingController } = await import('../../../src/app/tax/controllers/code-numbering.controller');
		return [TaxController.plugin(), TaxCodeNumberingController.plugin()] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [],
};
