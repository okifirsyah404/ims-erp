import { describe, expect, test } from 'bun:test';

import * as assetApi from '../../src/lib/asset-api';
import { formatAmount, formatIdr, minorToRupiah, rupiahToMinor } from '../../src/lib/format';

/** `Intl` separates the currency symbol with a no-break space. */
const nbsp = (text: string) => text.replace(/ /g, ' ');

describe('sen in storage, rupiah on screen (M06-3)', () => {
	test('UAT 1: an asset bought for Rp 2.500.000 is stored as 250.000.000 sen and shown as Rp 2.500.000 (no ",00", U-8)', () => {
		const stored = rupiahToMinor('2500000');
		expect(stored).toBe(250_000_000);
		expect(formatIdr(stored)).toBe(nbsp('Rp 2.500.000'));
	});

	test('UAT 2: disposal proceeds of Rp 500.000 are sent as 50.000.000 sen and shown as Rp 500.000', () => {
		const sent = rupiahToMinor('500000');
		expect(sent).toBe(50_000_000);
		expect(formatIdr(sent)).toBe(nbsp('Rp 500.000'));
	});

	test('the edit form reads the stored sen back as the rupiah typed', () => {
		expect(minorToRupiah(250_000_000)).toBe('2500000');
		expect(minorToRupiah(150_000_050)).toBe('1500000.5');
	});

	test('report tables show a bare id-ID number with sen only when present', () => {
		expect(formatAmount(250_000_000)).toBe('2.500.000');
		expect(formatAmount(123_456_789)).toBe('1.234.567,89');
		expect(formatAmount(150_000_050)).toBe('1.500.000,50');
	});

	test('asset-api no longer has its own formatter that skipped the division by 100', () => {
		expect('formatMoney' in assetApi).toBe(false);
	});
});
