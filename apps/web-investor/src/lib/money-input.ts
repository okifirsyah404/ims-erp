/**
 * Pure helpers behind `MoneyInput` (same rules as web-admin's).
 *
 * @remarks
 * A money field holds a **canonical rupiah string**: digits, an optional `.`
 * decimal separator, at most two decimals (sen), no grouping - exactly what
 * `toMinor` from `@ims-erp/common/money` reads. The text the person sees is the
 * `id-ID` rendering of it (`1.500.000,5`).
 */

/** Decimals a rupiah amount may carry (minor unit = sen, ADR-0002). */
const MAX_DECIMALS = 2;

/**
 * Turns whatever was typed or pasted into the canonical string.
 *
 * @remarks
 * `,` is the decimal separator and `.` the grouping mark, except a single `.`
 * followed by one or two digits (a pasted canonical value such as `1500000.5`).
 */
export function sanitizeMoney(raw: string): string {
	let text = raw.replace(/rp/gi, '').replace(/\s/g, '');
	text = text.replace(/[^\d.,]/g, '');

	let integer: string;
	let fraction: string | null = null;

	const comma = text.lastIndexOf(',');
	if (comma !== -1) {
		integer = text.slice(0, comma).replace(/\D/g, '');
		fraction = text.slice(comma + 1).replace(/\D/g, '').slice(0, MAX_DECIMALS);
	} else if (/^\d*\.\d{0,2}$/.test(text) && text.includes('.') && !/^\d{1,3}(\.\d{3})+$/.test(text)) {
		const dot = text.indexOf('.');
		integer = text.slice(0, dot);
		fraction = text.slice(dot + 1);
	} else {
		integer = text.replace(/\D/g, '');
	}

	integer = integer.replace(/^0+(?=\d)/, '');
	if (integer === '' && fraction !== null) integer = '0';

	return fraction === null ? integer : `${integer}.${fraction}`;
}

/** Groups a canonical value for display: `1500000.5` → `1.500.000,5`. */
export function formatMoneyDisplay(canonical: string): string {
	if (canonical === '') return '';
	const dot = canonical.indexOf('.');
	const integer = dot === -1 ? canonical : canonical.slice(0, dot);
	const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
	const fraction = dot === -1 ? '' : `,${canonical.slice(dot + 1)}`;
	return `${grouped}${fraction}`;
}
