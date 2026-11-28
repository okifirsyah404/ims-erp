import { AppError } from '@http/errors';

/** B-31: a live quotation or invoice already bills this ticket. */
export class TicketAlreadyBilledError extends AppError {
	constructor(code: string) {
		super(409, 'sales.ticketBilled', `This ticket is already billed by ${code}`, { code });
	}
}

/** B-31: the quotation or invoice names another customer than the ticket. */
export class TicketCustomerMismatchError extends AppError {
	constructor() {
		super(422, 'sales.ticketCustomer', 'The customer must be the ticket customer');
	}
}
