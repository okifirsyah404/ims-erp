import { AppError } from '@http/errors';

/** The key does not exist, or the caller may not see it (404 hides it). */
export class ApiKeyNotFoundError extends AppError {
	constructor() {
		super(404, 'apiKey.notFound', 'API key not found');
	}
}

/** The requested scope holds an action the caller does not have, or is empty. */
export class ApiKeyScopeError extends AppError {
	constructor() {
		super(422, 'apiKey.scopeNotAllowed', 'The scope may only hold permissions you currently have');
	}
}

/** The expiry is not in the future. */
export class ApiKeyExpiryError extends AppError {
	constructor() {
		super(422, 'apiKey.expiryInPast', 'The expiry must be in the future');
	}
}

/** The caller already holds the maximum number of active personal keys. */
export class ApiKeyLimitError extends AppError {
	constructor() {
		super(409, 'apiKey.limitReached', 'You already have 10 active personal keys; revoke one first');
	}
}

/** The key is already revoked. */
export class ApiKeyRevokedError extends AppError {
	constructor() {
		super(409, 'apiKey.alreadyRevoked', 'The key is already revoked');
	}
}

/** Licence keys keep a licensing row; they are revoked through the licensing route. */
export class ApiKeyLicensingRouteError extends AppError {
	constructor() {
		super(422, 'apiKey.useLicensingRoute', 'Licence keys are revoked from their application');
	}
}
