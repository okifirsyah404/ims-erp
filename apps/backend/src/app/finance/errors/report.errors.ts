/**
 * Financial report export errors (M12-16).
 *
 * @remarks
 * Extends {@link AppError}, so the shared `onError` arm in `@http/plugin`
 * maps it; the key resolves through `@providers/i18n/translator`.
 */
import { AppError } from '@http/errors';

/** The server has no Chromium or render base URL, so no PDF can be printed. */
export class ReportPdfUnavailableError extends AppError {
	constructor() {
		super(503, 'finance.reportPdfUnavailable', 'PDF printing is not configured on this server');
	}
}

/** A missing, wrong or expired render token, or an unknown report. */
export class ReportRenderNotFoundError extends AppError {
	constructor() {
		super(404, 'common.notFound', 'Not found');
	}
}
