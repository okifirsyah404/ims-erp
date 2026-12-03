import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 17: the company profile and letterheads. */
export const company: TOpenApiModule = {
	name: 'company',
	load: async () => {
		const { CompanyController } = await import('../../../src/app/company/controllers/company.controller');
		const { LetterheadController } = await import('../../../src/app/company/controllers/letterhead.controller');
		return [
			CompanyController.plugin(),
			LetterheadController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [],
};
