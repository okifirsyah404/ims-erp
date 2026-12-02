import { isValidPhoneNumber } from 'libphonenumber-js/min';

/**
 * Assembles a dial code and national number into E.164 (same rule as
 * web-admin): strips non-digits and a leading trunk zero, then validates with
 * the library the backend re-parses with.
 *
 * @returns the canonical number, or `''` when the pair is not valid.
 */
export function toE164(callingCode: string, national: string): string {
	const digits = national.replace(/\D/g, '').replace(/^0+/, '');
	const e164 = digits ? `+${callingCode}${digits}` : '';
	return e164 && isValidPhoneNumber(e164) ? e164 : '';
}
