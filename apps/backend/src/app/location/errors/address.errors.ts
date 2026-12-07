/**
 * Domain errors surfaced by the exported location address service.
 *
 * @remarks
 * Carries a locale key rather than translated prose; the caller's controller
 * resolves it per request.
 */
import { AppError } from '@http/errors';
import type { ApiKey } from '@providers/i18n/translator';

/** An address id does not resolve (or belongs to another owner). */
export class AddressNotFoundError extends AppError {
	constructor(addressId: string) {
		super(404, 'location.addressNotFound', 'Address not found', { addressId });
	}
}

/** An address field failed validation; `field` names the offending input. */
export class AddressValidationError extends AppError {
	constructor(field: string, key: ApiKey = 'location.addressInvalid') {
		super(422, key, 'Address is invalid', { field });
	}
}

/** A tag is outside the canonical vocabulary. */
export class AddressTagInvalidError extends AppError {
	constructor(tag: string) {
		super(422, 'location.addressTagInvalid', 'Unknown address tag', { tag });
	}
}

/** Coordinates are one-sided, out of range, or not numbers. */
export class AddressCoordinatesError extends AppError {
	constructor() {
		super(
			422,
			'location.addressCoordinatesInvalid',
			'Latitude and longitude must be set together and be in range',
		);
	}
}

/** The owner kind is not in the address owner vocabulary. */
export class AddressOwnerInvalidError extends AppError {
	constructor(ownerType: string) {
		super(422, 'location.addressOwnerInvalid', 'Unknown address owner type', {
			ownerType,
		});
	}
}
