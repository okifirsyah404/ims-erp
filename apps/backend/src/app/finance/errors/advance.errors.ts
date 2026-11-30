/**
 * Employee advance and settlement errors (ERP-0144, M09-7).
 */
import { AppError } from '@http/errors';

export class EmployeeAdvanceNotFoundError extends AppError {
	constructor() {
		super(404, 'accounting.advanceNotFound', 'Employee advance not found');
	}
}

export class ExpenseSettlementNotFoundError extends AppError {
	constructor() {
		super(404, 'accounting.settlementNotFound', 'Expense settlement not found');
	}
}

/** The advance or settlement is not in a state that allows the action. */
export class AdvanceStateError extends AppError {
	constructor(from: string, to: string) {
		super(409, 'accounting.advanceTransition', `Cannot move from ${from} to ${to}`, { from, to });
	}
}

/**
 * K1 (OB9, M09-7): the requester of an advance or the submitter of a
 * settlement approves it only as the owner; anyone else needs a second
 * person.
 */
export class AdvanceSameActorError extends AppError {
	constructor() {
		super(403, 'accounting.advanceSameActor', 'Only the owner may approve their own advance or settlement');
	}
}

/** KL-10 (M09-7): an advance is only for an employee with an open project task. */
export class AdvanceNoActiveTaskError extends AppError {
	constructor() {
		super(422, 'accounting.advanceNoActiveTask', 'An advance is only for an employee with an active project task');
	}
}

/** FU12 (M09-7): the employee still holds a disbursed advance that is not settled. */
export class AdvanceUnsettledError extends AppError {
	constructor(code: string) {
		super(422, 'accounting.advanceUnsettled', `Advance ${code} is not settled yet. Settle it before requesting a new advance`, { code });
	}
}

/** A settlement needs a disbursed advance without another open settlement. */
export class SettlementAdvanceError extends AppError {
	constructor() {
		super(422, 'accounting.settlementAdvanceInvalid', 'The advance must be disbursed and have no other open settlement');
	}
}
