import { parsePhoneNumberFromString } from 'libphonenumber-js/min';

/**
 * Links that hand a document to the customer without n8n (B-41, KF-S2): a
 * WhatsApp chat (`wa.me`) and an email draft (`mailto:`), both carrying the
 * document's public PDF link.
 */

/**
 * A phone number as `wa.me` wants it: country code and number, digits only.
 *
 * @remarks
 * Indonesian numbers are the default (`0812…` → `62812…`); a number written
 * with its own country code (`+65…`) keeps it. Uses `libphonenumber-js/min`,
 * like `toE164` in `./phone.ts`.
 *
 * @returns `null` when the text is not a valid phone number
 */
export function whatsAppNumber(phone: string | null | undefined): string | null {
	if (!phone?.trim()) return null;
	const parsed = parsePhoneNumberFromString(phone.trim(), 'ID');
	if (!parsed?.isValid()) return null;
	return parsed.number.replace(/^\+/, '');
}

/**
 * A `wa.me` link with a prefilled message. Without a valid number the link
 * opens WhatsApp's own "choose a chat" screen with the same message.
 */
export function whatsAppUrl(phone: string | null | undefined, message: string): string {
	const number = whatsAppNumber(phone);
	return `https://wa.me/${number ?? ''}?text=${encodeURIComponent(message)}`;
}

/** A `mailto:` link with a subject and body; the address may be empty (the user picks one). */
export function mailtoUrl(email: string | null | undefined, subject: string, body: string): string {
	const to = email?.trim() ? encodeURIComponent(email.trim()).replace(/%40/g, '@') : '';
	return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
