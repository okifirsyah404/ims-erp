import { inject, injectable } from 'tsyringe';
import { TICKET_REPOSITORY_TOKEN } from '../constants/di';
import type { ITicketRepository } from '../contracts/ticket.contract';
import { TicketNotBillableError, TicketNotFoundError } from '../errors/ticket.errors';

/** What another module may read about a ticket it bills (B-31). */
export type TBillableTicket = {
	id: string;
	code: string;
	customerId: string;
	customerName: string;
	/** Exact integer IDR minor units, as recorded when the ticket was resolved. */
	serviceCost: number;
	deviceDescription: string | null;
	serialNumber: string | null;
};

/**
 * Cross-module export facade of the ticket module (B-31, KF-P1).
 *
 * @remarks
 * Repository-only, so `sale` can depend on it without a service cycle
 * (ticket -> project -> sale already exists). It never writes: the link from
 * a quotation or invoice to the ticket lives on the sale side
 * (`sale.*.ticket_id`), which also decides whether the ticket is billed.
 */
@injectable()
export class ExportedTicketService {
	constructor(
		@inject(TICKET_REPOSITORY_TOKEN)
		private readonly tickets: Pick<ITicketRepository, 'findById'> & Partial<Pick<ITicketRepository, 'hasProjectTickets'>>,
	) {}

	/**
	 * A ticket that may be billed: done (resolved or closed), out of warranty,
	 * with a service cost and a customer.
	 *
	 * @throws {TicketNotFoundError} Unknown ticket
	 * @throws {TicketNotBillableError} Any of the rules above fails
	 */
	async resolveBillableTicket(id: string): Promise<TBillableTicket> {
		const ticket = await this.tickets.findById(id);
		if (!ticket) throw new TicketNotFoundError();
		if (ticket.status !== 'resolved' && ticket.status !== 'closed') throw new TicketNotBillableError('notDone');
		if (ticket.inWarranty) throw new TicketNotBillableError('inWarranty');
		if (!(ticket.serviceCost > 0)) throw new TicketNotBillableError('noCost');
		if (!ticket.customerId) throw new TicketNotBillableError('noCustomer');
		return {
			id: ticket.id,
			code: ticket.code,
			customerId: ticket.customerId,
			customerName: ticket.customerName,
			serviceCost: ticket.serviceCost,
			deviceDescription: ticket.deviceDescription ?? null,
			serialNumber: ticket.serialNumber ?? null,
		};
	}

	/** BE-3-6: whether a live service ticket names the project (no caller visibility). */
	async hasProjectTickets(projectId: string): Promise<boolean> {
		return this.tickets.hasProjectTickets ? this.tickets.hasProjectTickets(projectId) : false;
	}
}

