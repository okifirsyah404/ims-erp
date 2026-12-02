import { AppError } from '@http/errors';

/**
 * Domain errors of the investor portal (ERP-0254, part B3). Every key is
 * translated in `packages/locales/src/{en,id}/api.ts`. The guard refusals
 * (401/403) are raised by `src/authorization/investor-portal-guard.ts`.
 */

/** The emailed device code does not verify the device (IV-9, decision 14). */
export class InvestorDeviceCodeError extends AppError {
	private constructor(status: number, key: 'investor.device.codeInvalid' | 'investor.device.codeExpired', message: string, params?: Record<string, number>) {
		super(status, key, message, params);
	}

	/** Wrong code; the challenge stays open with `attemptsLeft` tries. */
	static invalid(attemptsLeft: number): InvestorDeviceCodeError {
		return new InvestorDeviceCodeError(400, 'investor.device.codeInvalid', 'The code is not correct', { attemptsLeft });
	}

	/** No open challenge: never asked, expired after 5 minutes, verified, or 5 wrong attempts. */
	static expired(): InvestorDeviceCodeError {
		return new InvestorDeviceCodeError(400, 'investor.device.codeExpired', 'The code has expired or was used up');
	}
}

/** A new code was asked for less than a minute after the previous one. */
export class InvestorDeviceRateLimitError extends AppError {
	constructor(seconds: number) {
		super(429, 'investor.device.rateLimited', 'A code was just sent; wait before asking for another one', { seconds });
	}
}

/** The trusted device is not one of the caller's live devices. */
export class InvestorDeviceNotFoundError extends AppError {
	constructor() {
		super(404, 'investor.device.notFound', 'Trusted device not found');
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
