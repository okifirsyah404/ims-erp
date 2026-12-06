/**
 * The one money module of the ERP (ADR-0032).
 *
 * @remarks
 * Money is stored and moved as exact integer IDR minor units (sen, ADR-0002);
 * the ERP has exactly one currency, IDR. Every conversion between a person's
 * rupiah and minor units, and every money format shown on a screen, goes
 * through this module so the rule "sen in storage, rupiah on screen" lives in
 * one place. Arithmetic is done by dinero.js on integers, never on floats.
 */
import { allocate as allocateDinero, dinero, halfEven, halfUp, multiply, toDecimal, toSnapshot, transformScale, type Dinero } from 'dinero.js';
import { IDR } from 'dinero.js/currencies';

/** The only currency of the ERP. */
export const MONEY_CURRENCY = IDR;

/** Minor units per rupiah (IDR exponent 2). */
export const MINOR_PER_RUPIAH = 100;

export type Money = Dinero<number, 'IDR'>;

/**
 * Wraps integer minor units (sen) as a dinero object.
 *
 * @throws RangeError when `minor` is not a safe integer: a float here is a bug
 * upstream, not something to round away silently.
 */
export function idr(minor: number): Money {
	if (!Number.isSafeInteger(minor)) {
		throw new RangeError(`Money must be integer minor units, got ${minor}`);
	}
	return dinero({ amount: minor, currency: IDR });
}

/** Integer minor units of a dinero object, at the IDR scale. */
export function minorOf(money: Money): number {
	return toSnapshot(transformScale(money, IDR.exponent, halfUp)).amount;
}

/**
 * Whole rupiah → minor units: `rupiah(2_500_000)` is `250_000_000` sen.
 *
 * @remarks
 * For fixed amounts written in code (seeders, fixtures), so a price reads as
 * the rupiah a person means instead of a number with two extra zeros.
 */
export function rupiah(whole: number): number {
	if (!Number.isSafeInteger(whole)) {
		throw new RangeError(`rupiah() takes whole rupiah, got ${whole}`);
	}
	return minorOf(dinero({ amount: whole, currency: IDR, scale: 0 }));
}

/**
 * Minor units × a whole count (days, units): `times(20_000_000, 5)` is
 * `100_000_000` sen.
 *
 * @throws RangeError when `count` is not a safe integer.
 */
export function times(minor: number, count: number): number {
	if (!Number.isSafeInteger(count)) {
		throw new RangeError(`times() takes a whole count, got ${count}`);
	}
	return minorOf(multiply(idr(minor), count));
}

/**
 * Splits minor units into `parts` near-equal shares that add up exactly to
 * the total; the leftover sen go to the first shares (M09-18: a freelance
 * day's rate over the projects of that day).
 *
 * @throws RangeError when `parts` is not a positive integer.
 */
export function splitEvenly(minor: number, parts: number): number[] {
	if (!Number.isSafeInteger(parts) || parts < 1) {
		throw new RangeError(`splitEvenly() takes a positive count, got ${parts}`);
	}
	return allocateDinero(idr(minor), Array.from({ length: parts }, () => 1)).map(minorOf);
}

/**
 * Splits minor units over integer weights so the parts add up exactly to the
 * total (ERP-0254: an investor pool over average daily capital, a cash cap
 * over the amounts owed).
 *
 * @remarks
 * Each part is first `floor(minor × weight / Σ weights)`, computed in BigInt
 * so large amounts times large weights stay exact (no float, no overflow).
 * The sen left over go one by one to the largest fractional remainders; a tie
 * goes to the earlier weight, so the result is deterministic. A zero weight
 * always gets 0. No part exceeds `minor × weight / Σ weights` rounded up.
 *
 * @throws RangeError when `minor` is not a non-negative safe integer, a weight
 * is not a non-negative safe integer, or `minor > 0` while every weight is 0.
 */
export function allocate(minor: number, weights: readonly number[]): number[] {
	if (!Number.isSafeInteger(minor) || minor < 0) {
		throw new RangeError(`allocate() takes non-negative integer minor units, got ${minor}`);
	}
	for (const weight of weights) {
		if (!Number.isSafeInteger(weight) || weight < 0) {
			throw new RangeError(`allocate() takes non-negative whole weights, got ${weight}`);
		}
	}
	const total = weights.reduce((sum, weight) => sum + BigInt(weight), 0n);
	if (total === 0n) {
		if (minor > 0) throw new RangeError('allocate() cannot split a positive amount over zero weights');
		return weights.map(() => 0);
	}
	const amount = BigInt(minor);
	const parts = weights.map((weight) => (amount * BigInt(weight)) / total);
	const remainders = weights.map((weight, index) => ({ index, remainder: (amount * BigInt(weight)) % total }));
	let leftover = amount - parts.reduce((sum, part) => sum + part, 0n);
	remainders.sort((a, b) => (a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1));
	for (const { index, remainder } of remainders) {
		if (leftover === 0n) break;
		if (remainder === 0n) continue;
		parts[index]! += 1n;
		leftover -= 1n;
	}
	return parts.map(Number);
}

/** Basis points in one whole: `10_000` bps = 100%. */
export const BPS_PER_WHOLE = 10_000;

/**
 * A percentage, in basis points, of minor units, rounded half-even to the sen
 * (ADR-0032 default): `percentOf(rupiah(100_000_000), 1_000)` is 10% =
 * `rupiah(10_000_000)`.
 *
 * @remarks
 * M11-4: the yearly return of an investor loan (`return_rate_bps`). The
 * product is exact (dinero scale 4) before the single rounding step.
 *
 * @throws RangeError when `bps` is not a non-negative safe integer.
 */
export function percentOf(minor: number, bps: number): number {
	if (!Number.isSafeInteger(bps) || bps < 0) {
		throw new RangeError(`percentOf() takes non-negative whole basis points, got ${bps}`);
	}
	const exact = multiply(idr(minor), { amount: bps, scale: 4 });
	return toSnapshot(transformScale(exact, IDR.exponent, halfEven)).amount;
}

/**
 * Minor units → whole rupiah, rounded half up: `toWholeRupiah(150)` is `2`,
 * `toWholeRupiah(149)` is `1`.
 *
 * @remarks
 * Finance gate D14 (decided 2026-11-27, T-5): tax is rounded to whole rupiah
 * per document. ERP-0257 (M10-9) writes the Coretax XML amounts with it.
 */
export function toWholeRupiah(minor: number): number {
	return toSnapshot(transformScale(idr(minor), 0, halfUp)).amount;
}

const CANONICAL = /^(-)?(\d*)(?:\.(\d*))?$/;

/**
 * Canonical rupiah text typed by a person (`"1500000.5"`, the shape
 * `MoneyInput` emits) → integer minor units.
 *
 * @remarks
 * Parsed as an exact decimal, not through a float. Empty input and a lone
 * `"-"` are `0`; text that is not a number is `NaN`, so callers keep their
 * validation. More than two decimals round half up, as the previous
 * `Math.round(value * 100)` did.
 */
export function toMinor(value: string): number {
	const text = value.trim();
	if (text === '' || text === '-') return 0;
	const match = CANONICAL.exec(text);
	if (!match) return Number.NaN;
	const [, sign, whole = '', fraction = ''] = match;
	if (whole === '' && fraction === '') return Number.NaN;
	const digits = Number(`${whole || '0'}${fraction}`);
	if (!Number.isSafeInteger(digits)) return Number.NaN;
	const amount = sign ? -digits : digits;
	return minorOf(dinero({ amount, currency: IDR, scale: fraction.length }));
}

/** A minor-unit value as it may arrive from an API: number, or text from a SQL aggregate. */
export type MinorInput = number | string | bigint;

/**
 * Brings a value that should be integer minor units to an integer for
 * display, or `null` when it is not a number at all.
 *
 * @remarks
 * Display only: a screen must not crash on an amount that an older preview
 * computed as a float, so the stray fraction of a sen is rounded half up the
 * way the previous `Intl` formatting did. Calculations use {@link idr}, which
 * refuses floats.
 */
function displayMinor(minor: MinorInput): number | null {
	const value = typeof minor === 'number' ? minor : Number(minor);
	if (!Number.isFinite(value)) return null;
	return Number.isInteger(value) ? value : Math.round(value);
}

/**
 * Integer minor units → canonical rupiah text for an input field:
 * `250_000_000` → `"2500000"`, `150_000_050` → `"1500000.5"`.
 */
export function fromMinor(minor: MinorInput): string {
	const value = displayMinor(minor);
	if (value === null) return '';
	const decimal = toDecimal(idr(value));
	return decimal.includes('.') ? decimal.replace(/\.?0+$/, '') : decimal;
}

/** Minor units → rupiah as a JS number, for charts and numeric exports only. */
export function toRupiahNumber(minor: MinorInput): number {
	const value = displayMinor(minor);
	return value === null ? Number.NaN : Number(toDecimal(idr(value)));
}

export type FormatIdrOptions = {
	/**
	 * `always` (default) two sen digits, `Rp 2.500.000,00`; `auto` sen only
	 * when present, `Rp 2.500.000,5`; `none` whole rupiah, `Rp 2.500.000`;
	 * `sen` no digits for whole rupiah, otherwise both sen digits:
	 * `Rp 2.500.000` and `Rp 2.500.000,50` (the web admin screen default, U-8).
	 */
	fraction?: 'always' | 'auto' | 'none' | 'sen';
	/**
	 * `currency` (default) the `Intl` IDR symbol; `space` `"Rp 1.000"`;
	 * `tight` `"Rp1.000"` (printed documents); `none` the number only.
	 */
	prefix?: 'currency' | 'space' | 'tight' | 'none';
	/** Digit grouping. `id-ID` by default; `en-US` only for the English quotation document. */
	locale?: 'id-ID' | 'en-US';
};

const FRACTION_DIGITS = {
	always: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
	auto: { minimumFractionDigits: 0, maximumFractionDigits: 2 },
	none: { minimumFractionDigits: 0, maximumFractionDigits: 0 },
} as const;

const PREFIX = { space: 'Rp ', tight: 'Rp', none: '' } as const;

/**
 * Formats integer minor units for display: `250_000_000` → `"Rp 2.500.000,00"`.
 *
 * @remarks
 * Pinned to `id-ID` by default on purpose: the ERP operates in rupiah
 * regardless of the UI language, so switching the interface to English must
 * not re-format money.
 */
export function formatIdr(minor: MinorInput, options: FormatIdrOptions = {}): string {
	const { fraction = 'always', prefix = 'currency', locale = 'id-ID' } = options;
	const integer = displayMinor(minor);
	if (integer === null) return '—';
	const value = Number(toDecimal(idr(integer)));
	const digits = FRACTION_DIGITS[fraction === 'sen' ? (integer % 100 === 0 ? 'none' : 'always') : fraction];
	if (prefix === 'currency') {
		return new Intl.NumberFormat(locale, {
			style: 'currency',
			currency: IDR.code,
			...digits,
		}).format(value);
	}
	return `${PREFIX[prefix]}${new Intl.NumberFormat(locale, digits).format(value)}`;
}
