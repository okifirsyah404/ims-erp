import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 21: automation (business events and webhooks, ADR-0034). */
export const automation: TOpenApiModule = {
	name: 'automation',
	load: async () => [] as Elysia[],
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [],
};
