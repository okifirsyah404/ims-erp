import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 18: the Indonesian administrative location tree. */
export const location: TOpenApiModule = {
	name: 'location',
	load: async () => {
		const { LocationController } = await import('../../../src/app/location/controllers/location.controller');
		return [
			LocationController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [],
};
