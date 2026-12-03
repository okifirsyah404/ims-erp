import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 23: the provider webhooks (documented in L-18; this module adds the coverage rules). */
export const webhook: TOpenApiModule = {
	name: 'webhook',
	load: async () => {
		const { WebhookController } = await import('../../../src/app/webhook/controllers/webhook.controller');
		return [WebhookController.plugin()] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [],
};