/**
 * Travel expense errors (M09-19, BP-1 to BP-6).
 *
 * @remarks
 * Keys resolve from the `api` namespace. `line` is the 1-based line number
 * the employee sees in the portal form.
 */
import { AppError } from '@http/errors';

/** BP-4: a line over its travel limit needs the employee's reason (at least 10 characters). */
export class TravelReasonRequiredError extends AppError {
	constructor(line: number) {
		super(422, 'accounting.travelReasonRequired', `Line ${line} is over the travel limit: give a reason of at least 10 characters`, { line });
	}
}

/** BP-3: every travel line except a meal needs a receipt photo. */
export class TravelReceiptRequiredError extends AppError {
	constructor(line: number) {
		super(422, 'accounting.travelReceiptRequired', `Line ${line} needs a receipt photo`, { line });
	}
}

/** The receipt is empty, too large, or not a JPEG/PNG/WebP/PDF (detected from its content). */
export class TravelReceiptFileError extends AppError {
	constructor(line: number, reason: 'empty' | 'size' | 'type') {
		super(422, `accounting.travelReceipt.${reason}`, `The receipt of line ${line} is not accepted (${reason})`, { line });
	}
}

/** BP-1: travel costs go to a project; a settlement of an advance without a project must name one. */
export class TravelProjectRequiredError extends AppError {
	constructor() {
		super(422, 'accounting.travelProjectRequired', 'Choose the project the travel costs belong to');
	}
}

/** BP-1: the employee files travel costs only for a project where they hold a task. */
export class TravelNoProjectTaskError extends AppError {
	constructor() {
		super(422, 'accounting.travelNoProjectTask', 'You can only file travel costs for a project where you have a task');
	}
}
