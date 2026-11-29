import { AppError } from '@http/errors';
import type { TPdfLinkProblem } from '../utils/pdf-link';

/**
 * B-41: no PDF link can be made: the server has no PDF renderer configured
 * (503), or the document was never filed in the registry (422).
 */
export class SalesPdfUnavailableError extends AppError {
	constructor(problem: TPdfLinkProblem) {
		super(problem === 'notConfigured' ? 503 : 422, `sales.pdfUnavailable.${problem}` as const, `PDF unavailable: ${problem}`);
	}
}

/** B-41: only a sent (or won) quotation, or an issued invoice, is shared with the customer. */
export class SalesNotShareableError extends AppError {
	constructor(kind: 'quotation' | 'invoice') {
		super(422, `sales.notShareable.${kind}` as const, `This ${kind} cannot be shared yet`);
	}
}
