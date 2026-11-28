import { inject, injectable } from 'tsyringe';
import { EXPORTED_TICKET_SERVICE_TOKEN } from '@app/ticket/constants/di';
import type { ExportedTicketService, TBillableTicket } from '@app/ticket/services/exported-ticket.service';
import { INVOICE_REPOSITORY_TOKEN } from '../constants/ar-di';
import { QUOTATION_REPOSITORY_TOKEN } from '../constants/di';
import type { TInvoiceRepository } from '../contracts/invoice.repository.interface';
import type { IQuotationRepository } from '../contracts/quotation.repository.interface';
import { TicketAlreadyBilledError, TicketCustomerMismatchError } from '../errors/ticket-billing.errors';

/** The live documents billing one ticket (B-31). */
export type TTicketBilling = {
	invoice: { id: string; code: string | null; status: string } | null;
	quotation: { id: string; code: string; status: string } | null;
};

/**
 * Billing a paid service ticket (B-31, KF-P1).
 *
 * @remarks
 * - The ticket module says whether a ticket is billable
 *   (`ExportedTicketService.resolveBillableTicket`); this service says whether
 *   it is already billed, because the link lives on `sale.quotations` and
 *   `sale.invoices` (`ticket_id`).
 * - "Live" = an invoice not void/cancelled, or a quotation not rejected,
 *   superseded or lost. A void invoice frees the ticket again.
 */
@injectable()
export class TicketBillingService {
	constructor(
		@inject(EXPORTED_TICKET_SERVICE_TOKEN)
		private readonly tickets: Pick<ExportedTicketService, 'resolveBillableTicket'>,
		@inject(INVOICE_REPOSITORY_TOKEN)
		private readonly invoices: Pick<TInvoiceRepository, 'findLiveByTicket'>,
		@inject(QUOTATION_REPOSITORY_TOKEN)
		private readonly quotations: Pick<IQuotationRepository, 'findLiveByTicket'>,
	) {}

	/** The live quotation and invoice of a ticket (the ticket page's billing card). */
	async billingOf(ticketId: string): Promise<TTicketBilling> {
		const [invoice, quotation] = await Promise.all([
			this.invoices.findLiveByTicket(ticketId),
			this.quotations.findLiveByTicket(ticketId),
		]);
		return {
			invoice: invoice ? { id: invoice.id, code: invoice.code, status: invoice.status } : null,
			quotation: quotation ? { id: quotation.id, code: quotation.code, status: quotation.status } : null,
		};
	}

	/**
	 * The ticket a new quotation or invoice may bill.
	 *
	 * @throws {TicketNotBillableError} Not done, under warranty, no cost (ticket module)
	 * @throws {TicketCustomerMismatchError} The document names another customer
	 * @throws {TicketAlreadyBilledError} A live quotation or invoice already bills it
	 */
	async assertBillable(ticketId: string, customerId: string | null): Promise<TBillableTicket> {
		const ticket = await this.tickets.resolveBillableTicket(ticketId);
		if (customerId && customerId !== ticket.customerId) throw new TicketCustomerMismatchError();
		const billing = await this.billingOf(ticketId);
		const document = billing.invoice?.code ?? billing.quotation?.code;
		if (billing.invoice || billing.quotation) throw new TicketAlreadyBilledError(document ?? '');
		return ticket;
	}
}
