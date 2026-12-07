import { describe, expect, test } from 'bun:test';

import { allocate, formatIdr, fromMinor, idr, minorOf, percentOf, rupiah, splitEvenly, times, toMinor, toRupiahNumber, toWholeRupiah } from '../src/money';

/** `Intl` separates the currency symbol with a no-break space. */
const nbsp = (text: string) => text.replace(/ /g, ' ');

describe('times / splitEvenly (M09-18)', () => {
	test('times() multiplies sen by a whole count', () => {
		expect(times(rupiah(200_000), 5)).toBe(rupiah(1_000_000));
		expect(times(7, 0)).toBe(0);
		expect(() => times(100, 1.5)).toThrow(RangeError);
	});

	test('splitEvenly() shares add up exactly, leftover sen first', () => {
		expect(splitEvenly(10, 3)).toEqual([4, 3, 3]);
		expect(splitEvenly(rupiah(200_000), 2)).toEqual([rupiah(100_000), rupiah(100_000)]);
		expect(splitEvenly(5, 1)).toEqual([5]);
		expect(() => splitEvenly(10, 0)).toThrow(RangeError);
	});
});

describe('toWholeRupiah (M10-9, D14)', () => {
	test('rounds sen half up to whole rupiah', () => {
		expect(toWholeRupiah(rupiah(3_052_500))).toBe(3_052_500);
		expect(toWholeRupiah(150)).toBe(2);
		expect(toWholeRupiah(149)).toBe(1);
		expect(toWholeRupiah(0)).toBe(0);
		expect(() => toWholeRupiah(1.5)).toThrow(RangeError);
	});
});

describe('percentOf (M11-4)', () => {
	test('basis points of sen, exact when it divides', () => {
		expect(percentOf(rupiah(100_000_000), 1_000)).toBe(rupiah(10_000_000));
		expect(percentOf(rupiah(500_000_000), 0)).toBe(0);
		expect(percentOf(12_345, 10_000)).toBe(12_345);
	});

	test('rounds half-even to the sen', () => {
		// 5 sen x 10% = 0.5 sen -> 0 (even); 15 sen x 10% = 1.5 sen -> 2 (even).
		expect(percentOf(5, 1_000)).toBe(0);
		expect(percentOf(15, 1_000)).toBe(2);
		// 7 sen x 15% = 1.05 sen -> 1.
		expect(percentOf(7, 1_500)).toBe(1);
	});

	test('refuses fractional or negative basis points', () => {
		expect(() => percentOf(100, 12.5)).toThrow(RangeError);
		expect(() => percentOf(100, -1)).toThrow(RangeError);
	});
});

describe('allocate (ERP-0254)', () => {
	test('parts follow the weights and add up exactly', () => {
		expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
		expect(allocate(rupiah(30_000_000), [rupiah(500_000_000), rupiah(250_000_000)])).toEqual([rupiah(20_000_000), rupiah(10_000_000)]);
		expect(allocate(10, [0, 3, 1])).toEqual([0, 8, 2]);
	});

	test('leftover sen go to the largest remainders, ties to the earlier weight', () => {
		// 10 x 1/6 = 1.67, 10 x 2/6 = 3.33, 10 x 3/6 = 5 -> remainders favour the first.
		expect(allocate(10, [1, 2, 3])).toEqual([2, 3, 5]);
		expect(allocate(2, [1, 1, 1])).toEqual([1, 1, 0]);
	});

	test('stays exact with large amounts times large weights (BigInt)', () => {
		const weights = [4_000_000_000_000_01, 3_000_000_000_000_03, 2_999_999_999_999_96];
		const parts = allocate(9_007_199_254_740, weights);
		expect(parts.reduce((sum, part) => sum + part, 0)).toBe(9_007_199_254_740);
		for (const part of parts) expect(Number.isSafeInteger(part)).toBe(true);
	});

	test('zero weights: zero amount is fine, a positive amount is refused', () => {
		expect(allocate(0, [0, 0])).toEqual([0, 0]);
		expect(allocate(0, [])).toEqual([]);
		expect(() => allocate(5, [0, 0])).toThrow(RangeError);
		expect(() => allocate(-1, [1])).toThrow(RangeError);
		expect(() => allocate(1.5, [1])).toThrow(RangeError);
		expect(() => allocate(1, [1.5])).toThrow(RangeError);
	});
});

describe('rupiah ↔ minor units (sen in storage)', () => {
	test('rupiah() turns whole rupiah into sen', () => {
		expect(rupiah(2_500_000)).toBe(250_000_000);
		expect(rupiah(0)).toBe(0);
		expect(rupiah(-500_000)).toBe(-50_000_000);
	});

	test('rupiah() refuses a fraction instead of rounding it away', () => {
		expect(() => rupiah(1.5)).toThrow(RangeError);
	});

	test('idr() refuses non-integer minor units', () => {
		expect(() => idr(10.5)).toThrow(RangeError);
		expect(minorOf(idr(1234))).toBe(1234);
	});

	test('toMinor parses canonical rupiah text exactly', () => {
		expect(toMinor('2500000')).toBe(250_000_000);
		expect(toMinor('500000')).toBe(50_000_000);
		expect(toMinor('1500000.5')).toBe(150_000_050);
		expect(toMinor('0.07')).toBe(7);
		expect(toMinor('-12.34')).toBe(-1234);
		expect(toMinor('.5')).toBe(50);
		expect(toMinor('12.')).toBe(1200);
	});

	test('toMinor keeps the old edge behaviour: empty is 0, garbage is NaN', () => {
		expect(toMinor('')).toBe(0);
		expect(toMinor('-')).toBe(0);
		expect(toMinor('abc')).toBeNaN();
		expect(toMinor('.')).toBeNaN();
	});

	test('toMinor rounds a third decimal half up, like Math.round(x * 100)', () => {
		expect(toMinor('1.005')).toBe(101);
		expect(toMinor('1.004')).toBe(100);
		expect(toMinor('-1.005')).toBe(Math.round(-100.5));
	});

	test('toMinor does not suffer float error where Math.round(x * 100) did', () => {
		// 1.005 * 100 = 100.49999999999999 in floats.
		expect(Math.round(Number('1.005') * 100)).toBe(100);
		expect(toMinor('1.005')).toBe(101);
	});

	test('fromMinor gives the canonical text MoneyInput reads back', () => {
		expect(fromMinor(250_000_000)).toBe('2500000');
		expect(fromMinor(150_000_050)).toBe('1500000.5');
		expect(fromMinor(7)).toBe('0.07');
		expect(fromMinor(-1234)).toBe('-12.34');
		expect(fromMinor(0)).toBe('0');
	});

	test('fromMinor and toMinor round-trip', () => {
		for (const minor of [0, 1, 99, 100, 250_000_000, 150_000_050, -1234]) {
			expect(toMinor(fromMinor(minor))).toBe(minor);
		}
	});

	test('toRupiahNumber divides by 100 for charts and numeric exports', () => {
		expect(toRupiahNumber(250_000_000)).toBe(2_500_000);
		expect(toRupiahNumber(150_000_050)).toBe(1_500_000.5);
	});
});

describe('formatIdr (rupiah on screen)', () => {
	test('default shows rupiah with two sen digits', () => {
		expect(formatIdr(250_000_000)).toBe(nbsp('Rp 2.500.000,00'));
		expect(formatIdr(50_000_000)).toBe(nbsp('Rp 500.000,00'));
		expect(formatIdr(123_456_789)).toBe(nbsp('Rp 1.234.567,89'));
	});

	test('the stored sen value is never shown as rupiah (M06-3 regression)', () => {
		expect(formatIdr(250_000_000)).not.toContain('250.000.000');
	});

	test('fraction auto and none', () => {
		expect(formatIdr(150_000_050, { fraction: 'auto', prefix: 'space' })).toBe('Rp 1.500.000,5');
		expect(formatIdr(250_000_000, { fraction: 'auto', prefix: 'tight' })).toBe('Rp2.500.000');
		expect(formatIdr(3_850_000_000, { fraction: 'none', prefix: 'space' })).toBe('Rp 38.500.000');
		expect(formatIdr(250_000_000, { fraction: 'none' })).toBe(nbsp('Rp 2.500.000'));
	});

	test('fraction sen: no ",00" for whole rupiah, both digits when sen are present (U-8)', () => {
		expect(formatIdr(250_000_000, { fraction: 'sen' })).toBe(nbsp('Rp 2.500.000'));
		expect(formatIdr(150_000_050, { fraction: 'sen', prefix: 'space' })).toBe('Rp 1.500.000,50');
		expect(formatIdr(-150_000, { fraction: 'sen' })).toBe(nbsp('-Rp 1.500'));
		expect(formatIdr(123_456_789, { fraction: 'sen', prefix: 'none' })).toBe('1.234.567,89');
	});

	test('number only, and the English quotation grouping', () => {
		expect(formatIdr(123_456_789, { fraction: 'auto', prefix: 'none' })).toBe('1.234.567,89');
		expect(formatIdr(123_456_789, { fraction: 'auto', prefix: 'none', locale: 'en-US' })).toBe('1,234,567.89');
	});

	test('display tolerates SQL aggregate text and stray float previews', () => {
		expect(formatIdr('250000000')).toBe(nbsp('Rp 2.500.000,00'));
		expect(formatIdr(49_950.4)).toBe(nbsp('Rp 499,50'));
		expect(formatIdr(Number.NaN)).toBe('—');
		expect(fromMinor('150000050')).toBe('1500000.5');
		expect(fromMinor(Number.NaN)).toBe('');
	});

	test('negative amounts keep their sign', () => {
		expect(formatIdr(-50_000, { fraction: 'auto', prefix: 'none' })).toBe('-500');
	});
});
