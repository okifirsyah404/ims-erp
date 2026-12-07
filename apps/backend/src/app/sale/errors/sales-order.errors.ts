import { AppError } from '@http/errors';

/** The order does not exist, is archived, or is not visible to the caller. */
export class SalesOrderNotFoundError extends AppError {
	constructor() {
		super(404, 'sales.orderNotFound', 'Sales order not found');
	}
}

/** Only an approved or sent quotation becomes a sales order. */
export class SalesOrderQuotationNotReadyError extends AppError {
	constructor() {
		super(422, 'sales.orderQuotationNotReady', 'Only an approved or sent quotation can become a sales order');
	}
}

/** The quotation already has a live order (also the race between two). */
export class SalesOrderExistsError extends AppError {
	constructor() {
		super(409, 'sales.orderExists', 'This quotation already has a sales order');
	}
}

/** Only a confirmed order can be cancelled. */
export class SalesOrderNotCancellableError extends AppError {
	constructor() {
		super(422, 'sales.orderNotCancellable', 'Only a confirmed sales order can be cancelled');
	}
}

/** An order with live (not void) invoices cannot be cancelled. */
export class SalesOrderBilledError extends AppError {
	constructor() {
		super(422, 'sales.orderBilled', 'This sales order has invoices; void them before cancelling');
	}
}

/**
 * DB-3-6 (BE-3-6): the order created its project and work was recorded on it
 * (evidence, a started task, a BAST, a warranty, a licence, a cost, a site
 * visit, a ticket or another order), or it left `preparation`.
 */
export class SalesOrderHasProjectWorkError extends AppError {
	constructor() {
		super(422, 'sales.orderHasProjectWork', 'The project of this sales order already has work; it cannot be cancelled');
	}
}
