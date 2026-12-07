import { AppError } from '@http/errors';

/** The webhook does not exist (or was deleted). */
export class WebhookNotFoundError extends AppError {
	constructor() {
		super(404, 'automation.webhookNotFound', 'Webhook not found');
	}
}

/** The delivery does not exist. */
export class WebhookDeliveryNotFoundError extends AppError {
	constructor() {
		super(404, 'automation.deliveryNotFound', 'Delivery not found');
	}
}

/** The URL is not an https URL, or points at a private network address. */
export class WebhookUrlError extends AppError {
	constructor(problem: 'invalid' | 'notHttps' | 'privateTarget') {
		super(422, `automation.webhookUrl.${problem}`, 'The webhook URL is not allowed');
	}
}

/** A topic the creator may not read. */
export class WebhookTopicError extends AppError {
	constructor() {
		super(422, 'automation.webhookTopicNotAllowed', 'You may only subscribe to topics you can read');
	}
}

/** `WEBHOOK_SECRET_KEY` is not set, so secrets cannot be stored or used. */
export class WebhookSecretKeyMissingError extends AppError {
	constructor() {
		super(503, 'automation.webhookSecretKeyMissing', 'Webhook signing is not configured on the server');
	}
}
