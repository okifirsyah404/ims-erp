import { AppError } from '@http/errors';

/**
 * Domain errors of the investor portal (ERP-0254, part B3). Every key is
 * translated in `packages/locales/src/{en,id}/api.ts`. The guard refusals
 * (401/403) are raised by `src/authorization/investor-portal-guard.ts`.
 */

/** The profile photo is missing, not an image, or larger than 2 MB (`POST /me/photo`). */
export class InvestorPhotoInvalidError extends AppError {
	constructor(status: 400 | 413 | 415 = 415) {
		super(status, 'investor.portal.photoInvalid', 'The photo must be an image up to 2 MB');
	}
}

/** The investor app role does not grant this portal action (`appRoleGrants.investor`). */
export class InvestorPortalPermissionError extends AppError {
	constructor() {
		super(403, 'investor.portal.forbidden', 'Your account may not do this in the investor portal');
	}
}

/** The PDF export needs the Chromium renderer, which this server does not have. */
export class InvestorExportUnavailableError extends AppError {
	constructor() {
		super(503, 'investor.export.unavailable', 'PDF printing is not set up on this server');
	}
}
