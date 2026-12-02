import { describe, expect, test } from 'bun:test';
import { rupiah } from '@ims-erp/common/money';
import { buildFlatLoanSchedule } from '../../src/app/investor/utils/loan-schedule';

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

describe('buildFlatLoanSchedule (M11-4, G14)', () => {
	test('Rp 100 jt, 10%/year, 12 months: flat principal + one yearly return', () => {
		const rows = buildFlatLoanSchedule({
			principalAmount: rupiah(100_000_000),
			returnType: 'percent_per_year',
			returnRateBps: 1_000,
			installmentCount: 12,
			firstDueDate: '2026-12-01',
		});
		expect(rows).toHaveLength(12);
		expect(sum(rows.map((row) => row.principalAmount))).toBe(rupiah(100_000_000));
		expect(sum(rows.map((row) => row.returnAmount))).toBe(rupiah(10_000_000));
		expect(rows[0]!.principalAmount).toBe(833_333_334);
		expect(rows[11]!.principalAmount).toBe(833_333_333);
		expect(rows.every((row) => row.totalAmount === row.principalAmount + row.returnAmount)).toBe(true);
		expect(rows[0]!.dueDate).toBe('2026-12-01');
		expect(rows[11]!.dueDate).toBe('2027-11-01');
		expect(rows.map((row) => row.sequence)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
	});

	test('24 months return exactly two yearly returns', () => {
		const rows = buildFlatLoanSchedule({
			principalAmount: rupiah(60_000_000),
			returnType: 'percent_per_year',
			returnRateBps: 1_200,
			installmentCount: 24,
			firstDueDate: '2027-01-15',
		});
		expect(sum(rows.map((row) => row.returnAmount))).toBe(rupiah(14_400_000));
		expect(sum(rows.map((row) => row.principalAmount))).toBe(rupiah(60_000_000));
	});

	test('fixed return is split evenly over the installments', () => {
		const rows = buildFlatLoanSchedule({
			principalAmount: rupiah(10_000_000),
			returnType: 'fixed_amount',
			returnAmount: 100,
			installmentCount: 3,
			firstDueDate: '2027-01-10',
		});
		expect(rows.map((row) => row.returnAmount)).toEqual([34, 33, 33]);
	});

	test('due dates clamp to the month end', () => {
		const rows = buildFlatLoanSchedule({
			principalAmount: rupiah(3_000_000),
			returnType: 'fixed_amount',
			returnAmount: 0,
			installmentCount: 3,
			firstDueDate: '2027-01-31',
		});
		expect(rows.map((row) => row.dueDate)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
	});

	test('refuses an input that cannot form a schedule', () => {
		const base = { principalAmount: rupiah(1_000_000), installmentCount: 2, firstDueDate: '2027-01-01' };
		expect(() => buildFlatLoanSchedule({ ...base, returnType: 'percent_per_year' })).toThrow(RangeError);
		expect(() => buildFlatLoanSchedule({ ...base, returnType: 'fixed_amount', returnAmount: -1 })).toThrow(RangeError);
		expect(() => buildFlatLoanSchedule({ ...base, principalAmount: 0, returnType: 'fixed_amount', returnAmount: 0 })).toThrow(RangeError);
		expect(() => buildFlatLoanSchedule({ ...base, installmentCount: 0, returnType: 'fixed_amount', returnAmount: 0 })).toThrow(RangeError);
		expect(() => buildFlatLoanSchedule({ ...base, firstDueDate: 'nope', returnType: 'fixed_amount', returnAmount: 0 })).toThrow(RangeError);
	});
});
