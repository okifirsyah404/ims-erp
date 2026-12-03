import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 13: service tickets. */
export const ticket: TOpenApiModule = {
	name: 'ticket',
	load: async () => {
		const { TicketController } = await import('../../../src/app/ticket/controllers/ticket.controller');
		const { TicketCodeNumberingController } = await import('../../../src/app/ticket/controllers/code-numbering.controller');
		return [
			TicketController.plugin(),
			TicketCodeNumberingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: ['post /tickets/{id}/start', 'post /tickets/{id}/reopen'],
};
