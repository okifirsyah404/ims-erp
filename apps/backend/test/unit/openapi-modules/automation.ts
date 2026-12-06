import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 21: the automation outbox. */
export const automation: TOpenApiModule = {
	name: 'automation',
	load: async () => {
		const { OutboxController } = await import('../../../src/app/automation/controllers/outbox.controller');
		return [
			OutboxController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /automation/outbox/{id}/retry',
	],
};
