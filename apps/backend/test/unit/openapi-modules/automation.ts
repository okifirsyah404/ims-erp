import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 21: WhatsApp assistant, FAQ and the automation outbox. */
export const automation: TOpenApiModule = {
	name: 'automation',
	load: async () => {
		const { WhatsappController } = await import('../../../src/app/automation/controllers/whatsapp.controller');
		const { FaqController } = await import('../../../src/app/automation/controllers/faq.controller');
		const { OutboxController } = await import('../../../src/app/automation/controllers/outbox.controller');
		return [
			WhatsappController.plugin(),
			FaqController.plugin(),
			OutboxController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /automation/whatsapp/conversations/{id}/lead',
		'post /automation/whatsapp/conversations/{id}/resume',
		'post /automation/whatsapp/conversations/{id}/close',
		'post /automation/whatsapp/messages/{id}/retry',
		'post /automation/outbox/{id}/retry',
	],
};
