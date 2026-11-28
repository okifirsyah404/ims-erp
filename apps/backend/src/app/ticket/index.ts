/**
 * Public entry point of the ticket module (`/tickets`, ADR-0024 Q13/Q29).
 *
 * @remarks
 * Replaces the former `aftersales` module: warranty certificates moved to
 * `project`, the service tickets and their messages stay here. The customer
 * portal reads tickets through `ExportedTicketService`.
 */
import Elysia from 'elysia';

import { TicketCodeNumberingController } from './controllers/code-numbering.controller';
import { TicketController } from './controllers/ticket.controller';

export { registerTicket } from './container';
export { EXPORTED_TICKET_SERVICE_TOKEN, TICKET_SERVICE_TOKEN } from './constants/di';
export type { ExportedTicketService, TBillableTicket } from './services/exported-ticket.service';
export type { TicketService } from './services/ticket.service';

/** Elysia instance mounting every ticket controller. */
export function ticketModule() {
	return new Elysia({ name: 'ticket' })
		// Static `/code-numberings` routes: settings of this module's series.
		.use(TicketCodeNumberingController.plugin())
		.use(TicketController.plugin());
}
