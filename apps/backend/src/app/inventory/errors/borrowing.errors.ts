/**
 * Borrowing domain errors.
 *
 * @remarks
 * Each extends {@link AppError} so the shared `onError` arm in
 * `@http/plugin` maps it without a per-module arm. Keys resolve through
 * `@providers/i18n/translator`, so this module owns no English prose.
 */
import { AppError } from '@http/errors';

/** The requested borrowing does not exist (or is soft-deleted). */
export class BorrowingNotFoundError extends AppError {
	constructor() {
		super(404, 'assets.borrowingNotFound', 'Borrowing not found');
	}
}

/** The requested borrowing item does not exist on this borrowing. */
export class BorrowingItemNotFoundError extends AppError {
	constructor() {
		super(404, 'assets.borrowingLineNotFound', 'Borrowing item not found');
	}
}

/** The requested asset is not on this borrowing. */
export class UnitNotOnBorrowingError extends AppError {
	constructor() {
		super(
			422,
			'assets.unitNotOnBorrowing',
			'That asset is not issued on this borrowing',
		);
	}
}

/**
 * A borrowing status change the state machine does not allow.
 *
 * @remarks
 * 422: the request is well-formed and the document exists, but the edge is
 * forbidden (issuing a rejected borrowing, returning an unissued one).
 */
export class BorrowingTransitionError extends AppError {
	constructor(from: string, to: string) {
		super(
			422,
			'assets.borrowingTransition',
			`A borrowing cannot move from "${from}" to "${to}"`,
			{ from, to },
		);
	}
}

/** The borrowing code could not be allocated after repeated collisions. */
export class BorrowingCodeTakenError extends AppError {
	constructor() {
		super(
			409,
			'assets.borrowingCodeTaken',
			'Could not allocate a unique borrowing code',
		);
	}
}

/** A borrowing was raised with no items. */
export class BorrowingHasNoItemsError extends AppError {
	constructor() {
		super(
			422,
			'assets.borrowingHasNoLines',
			'A borrowing must have at least one item',
		);
	}
}

/**
 * An asset could not be issued because it is not available.
 *
 * @remarks
 * Distinct from `InsufficientStockError` because the cause is asset custody
 * (`status <> 'ready'`), not a balance shortfall. Both can appear on the
 * same request; the asset is checked first.
 */
export class UnitNotAvailableError extends AppError {
	constructor(serialNumber: string, status: string) {
		super(
			422,
			'assets.unitNotAvailable',
			`Asset "${serialNumber}" cannot be issued: it is ${status}`,
			{ serialNumber, status },
		);
	}
}

/** The borrower identity is inconsistent with `borrower_type`. */
export class BorrowerIdentityError extends AppError {
	constructor(reason: string) {
		super(422, 'assets.borrowerIdentity', reason);
	}
}

/** A guest borrowing is missing identity data a guest must provide. */
export class GuestIdentityIncompleteError extends AppError {
	constructor(field: string) {
		super(
			422,
			'assets.guestIdentityIncomplete',
			`A guest borrower must provide ${field}`,
			{ field },
		);
	}
}

/**
 * The caller tried to approve a borrowing they raised and is not the owner
 * (M06-2, K1: only the owner approves their own document, audited).
 */
export class BorrowingSelfApprovalForbiddenError extends AppError {
	constructor() {
		super(
			403,
			'assets.borrowingSelfApprovalForbidden',
			'Your own borrowing request must be approved by a colleague or the owner',
		);
	}
}

/**
 * C13 (PH-PINJAM): a still-`requested` request is handed over only after it
 * is approved; only the owner may hand it over directly (the implicit
 * approval then follows K1 and is audited).
 */
export class BorrowingNotApprovedError extends AppError {
	constructor() {
		super(409, 'assets.borrowingNotApproved', 'The request must be approved before the units are handed over');
	}
}

/**
 * A line's due date has already passed at hand-over (PH-PINJAM-F1): the
 * `borrowing_items_due_after_issue_check` constraint would reject the write,
 * so the request's due date is extended first.
 */
export class BorrowingDuePassedError extends AppError {
	constructor() {
		super(409, 'assets.borrowingDuePassed', 'The due date has passed; extend it before handing the units over');
	}
}

/**
 * The caller tried to issue a still-`requested` request they raised and is not
 * the owner (M06-1, narrowed by M06-2/K1): issuing from `requested` approves
 * implicitly, so it follows the same rule as approving.
 */
export class BorrowingSelfIssueForbiddenError extends AppError {
	constructor() {
		super(
			403,
			'assets.borrowingSelfIssueForbidden',
			'You cannot issue a request you raised before a colleague or the owner approves it',
		);
	}
}

/**
 * The caller tried to cancel a request someone else raised and is not the
 * owner (M06-2). Before M06-2 this answered with the self-approval message.
 */
export class BorrowingCancelForbiddenError extends AppError {
	constructor() {
		super(
			403,
			'assets.borrowingCancelForbidden',
			'Only the person who raised this request, or the owner, can cancel it',
		);
	}
}
