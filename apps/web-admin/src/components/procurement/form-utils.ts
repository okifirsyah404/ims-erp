import type { TSummaryItem } from '@/components/form/form-error-summary';
import { focusControl } from '@/lib/form-validation';

/** Field errors of a P7-6 form, keyed by the control `id` in top-to-bottom order. */
export type TFormErrors = Record<string, string | undefined>;

/** The summary lines of a P7-6 form (U-7b). */
export function summaryItems(errors: TFormErrors): TSummaryItem[] {
	return Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));
}

/**
 * Shows the errors of a submit and moves the cursor to the first wrong field.
 *
 * @returns `true` when the form may be sent
 */
export function acceptOrFocus(errors: TFormErrors, set: (errors: TFormErrors) => void): boolean {
	set(errors);
	const first = Object.entries(errors).find(([, text]) => Boolean(text))?.[0];
	if (first) {
		focusControl(first);
		return false;
	}
	return true;
}

/**
 * Whether a `CountryPhoneField` holds a typed but invalid number.
 *
 * @remarks
 * The field reports this through `setCustomValidity`, which `noValidate`
 * forms no longer act on, and emits `''` meanwhile.
 */
export function phoneInvalid(id: string): boolean {
	const element = document.getElementById(id);
	return element instanceof HTMLInputElement && element.validity.customError;
}

/** A loose e-mail shape check; the server repeats the real one. */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Whether `value` is an absolute http(s) URL. */
export function isWebUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === 'http:' || url.protocol === 'https:';
	} catch {
		return false;
	}
}

/** The message of a failed request, shown on the form (P7-6). */
export function causeMessage(cause: unknown, fallback: string): string {
	return cause instanceof Error ? cause.message : fallback;
}
