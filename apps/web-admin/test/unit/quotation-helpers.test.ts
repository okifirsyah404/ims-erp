import { describe, expect, test } from 'bun:test';
import { formatBusinessDate, formatBusinessDateLong, formatIdr, rupiahToMinor } from '../../src/lib/format';
import { bpsToPercent, formatBps, percentToBps } from '../../src/lib/investor-api';
import { percentDiscount, previewLineTotal, previewTotals, termLines } from '../../src/lib/quotation-api';
import { terbilangRupiah } from '../../src/lib/terbilang';

describe('quotation previews (mirror the server rules)', () => {
	test('a fractional quantity rounds half-up; the discount is taken off the line', () => {
		expect(previewLineTotal({ quantity: '12.5', unitPrice: 10_001, discountAmount: 0 })).toBe(125_013);
		expect(previewLineTotal({ quantity: '2', unitPrice: 150_000_00, discountAmount: 10_000_00 })).toBe(290_000_00);
	});

	test('11% VAT on subtotal minus discounts', () => {
		const line = { itemId: null, name: 'x', specification: null, unit: 'pcs' as const };
		const totals = previewTotals([[{ ...line, quantity: '3', unitPrice: 333_33, discountAmount: 0 }]], true, 1100);
		expect(totals).toMatchObject({ subtotal: 999_99, discountTotal: 0, taxTotal: 110_00, grandTotal: 1_109_99 });
		expect(previewTotals([[{ ...line, quantity: '1', unitPrice: 100, discountAmount: 0 }]], false, 1100).taxTotal).toBe(0);
	});
});

describe('document helpers', () => {
	test('terbilang in Indonesian, with sen only when present', () => {
		expect(terbilangRupiah(3_330_000_000)).toBe('Tiga puluh tiga juta tiga ratus ribu rupiah');
		expect(terbilangRupiah(1_000_050)).toBe('Sepuluh ribu rupiah lima puluh sen');
	});

	test('money and business dates', () => {
		expect(formatIdr(123_456_789).replace(/\s/g, ' ')).toBe('Rp 1.234.567,89');
		expect(rupiahToMinor('1234.56')).toBe(123_456);
		expect(formatBusinessDate('2026-11-05', 'id')).toBe('5 Nov 2026');
		expect(formatBusinessDateLong('2026-11-05', 'id')).toBe('5 November 2026');
		expect(formatBusinessDate(null)).toBe('—');
	});
});

describe('PH-SPH: discount as a percent (FU3)', () => {
	test('10% of a Rp 1.000.000 line is Rp 100.000; out-of-range and empty percents are safe', () => {
		expect(percentDiscount(rupiahToMinor('1000000'), '10')).toBe(rupiahToMinor('100000'));
		expect(percentDiscount(rupiahToMinor('333'), '33.33')).toBe(11_099); // 110.99 rupiah, half-up
		expect(percentDiscount(rupiahToMinor('1000'), '150')).toBe(rupiahToMinor('1000'));
		expect(percentDiscount(rupiahToMinor('1000'), '')).toBe(0);
		expect(percentDiscount(rupiahToMinor('1000'), '-5')).toBe(0);
	});
});

describe('WA-10-2: sections and the net discount (BE-12-1 rules)', () => {
	const line = (unitPrice: number, discountAmount = 0, quantity = '1') => ({ quantity, unitPrice, discountAmount });

	test('section totals, sub total, net discount, total after discount, VAT, grand total', () => {
		const totals = previewTotals(
			[
				[line(rupiahToMinor('1000000'), rupiahToMinor('100000')), line(rupiahToMinor('500000'))],
				[line(rupiahToMinor('250000'), 0, '2')],
			],
			true,
			1100,
			500,
		);
		expect(totals).toEqual({
			sectionTotals: [rupiahToMinor('1400000'), rupiahToMinor('500000')],
			subtotal: rupiahToMinor('2000000'),
			sectionsSubtotal: rupiahToMinor('1900000'),
			netDiscountAmount: rupiahToMinor('95000'),
			discountTotal: rupiahToMinor('195000'),
			totalAfterDiscount: rupiahToMinor('1805000'),
			taxTotal: rupiahToMinor('198550'),
			grandTotal: rupiahToMinor('2003550'),
		});
	});

	test('the net discount rounds half-even to the sen; a zero rate takes nothing', () => {
		// 1 sen × 25% = 0.25 → 0; 3 sen × 25% = 0.75 → 1.
		expect(previewTotals([[line(1)]], false, 0, 2500).netDiscountAmount).toBe(0);
		expect(previewTotals([[line(3)]], false, 0, 2500).netDiscountAmount).toBe(1);
		// 2 sen × 25% = 0.5 → 0 (even); 6 sen × 25% = 1.5 → 2 (even).
		expect(previewTotals([[line(2)]], false, 0, 2500).netDiscountAmount).toBe(0);
		expect(previewTotals([[line(6)]], false, 0, 2500).netDiscountAmount).toBe(2);
		expect(previewTotals([[line(rupiahToMinor('1000'))]], true, 1100, 0)).toMatchObject({ netDiscountAmount: 0, totalAfterDiscount: rupiahToMinor('1000') });
	});

	test('typed percent to basis points without float errors, and back', () => {
		expect(percentToBps('5.25')).toBe(525);
		expect(percentToBps('0.29')).toBe(29);
		expect(percentToBps('12,5')).toBe(1250);
		expect(percentToBps('100')).toBe(10_000);
		expect(percentToBps('100.01')).toBeNull();
		expect(percentToBps('1.234')).toBeNull();
		expect(percentToBps('-1')).toBeNull();
		expect(bpsToPercent(525)).toBe('5.25');
		expect(bpsToPercent(500)).toBe('5');
	});

	test('rates in the print labels: Indonesian decimal comma, no trailing zeros', () => {
		expect(formatBps(500, 'id')).toBe('5%');
		expect(formatBps(525, 'id')).toBe('5,25%');
		expect(formatBps(1250, 'id')).toBe('12,5%');
		expect(formatBps(1100, 'id')).toBe('11%');
	});

	test('terms print as a list; typed markers are dropped', () => {
		expect(termLines('1. Harga belum termasuk PPN\n\n2) DP 30%\n- Garansi 1 tahun\r\nPengiriman 2 minggu')).toEqual([
			'Harga belum termasuk PPN',
			'DP 30%',
			'Garansi 1 tahun',
			'Pengiriman 2 minggu',
		]);
	});
});
