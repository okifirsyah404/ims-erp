/**
 * Percent fields of the investor pages (ERP-0254) are sent as basis points
 * (30% → 3000), with string arithmetic so no float rounding slips in, and the
 * settings form shows the effective date of a new version (G11).
 */
import { describe, expect, test } from 'bun:test';

import { loanTermsFrom } from '@/components/investor/investor-agreements';
import { settingsInputFrom } from '@/components/investor/profit-sharing-settings-page';
import { bpsToPercent, formatBps, nextPeriodStart, percentToBps } from '@/lib/investor-api';

describe('percentToBps', () => {
	test('whole and decimal percentages become exact basis points', () => {
		expect(percentToBps('30')).toBe(3000);
		expect(percentToBps('12,5')).toBe(1250);
		expect(percentToBps('12.5')).toBe(1250);
		expect(percentToBps('0.29')).toBe(29);
		expect(percentToBps('0,01')).toBe(1);
		expect(percentToBps(' 100 ')).toBe(10_000);
		expect(percentToBps('0')).toBe(0);
	});

	test('blank, negative, over 100% or more than two decimals is refused', () => {
		for (const value of ['', ' ', '-5', '100.01', '101', '1.234', 'abc', '1e2']) {
			expect(percentToBps(value)).toBeNull();
		}
	});

	test('round trip and display', () => {
		expect(bpsToPercent(3000)).toBe('30');
		expect(bpsToPercent(1250)).toBe('12.5');
		expect(bpsToPercent(29)).toBe('0.29');
		expect(percentToBps(bpsToPercent(1234))).toBe(1234);
		expect(formatBps(1250, 'id')).toBe('12,5%');
		expect(formatBps(1250, 'en')).toBe('12.5%');
		expect(formatBps(null)).toBe('—');
	});
});

describe('settings form', () => {
	test('percentages are sent as basis points and the minimum cash as minor units', () => {
		const { errors, input } = settingsInputFrom({ frequency: 'quarterly', share: '30', reserve: '10', minCash: '50000000', note: ' ' });
		expect(errors).toEqual({ share: null, reserve: null, minCash: null });
		expect(input).toEqual({
			frequency: 'quarterly',
			investorShareBps: 3000,
			reserveBps: 1000,
			minCashBalance: 5_000_000_000,
			note: null,
		});
	});

	test('a blank or impossible percentage blocks the save', () => {
		const { errors, input } = settingsInputFrom({ frequency: 'monthly', share: '', reserve: '120', minCash: '', note: '' });
		expect(input).toBeNull();
		expect(errors).toEqual({ share: 'required', reserve: 'invalid', minCash: 'required' });
	});

	test('a new version starts at the next calendar period of its frequency', () => {
		expect(nextPeriodStart('2026-12-02', 'monthly')).toBe('2027-01-01');
		expect(nextPeriodStart('2026-11-15', 'quarterly')).toBe('2027-01-01');
		expect(nextPeriodStart('2026-02-10', 'quarterly')).toBe('2026-04-01');
		expect(nextPeriodStart('2026-03-31', 'semiannual')).toBe('2026-07-01');
		expect(nextPeriodStart('2026-07-01', 'semiannual')).toBe('2027-01-01');
		expect(nextPeriodStart('2026-01-01', 'annual')).toBe('2027-01-01');
	});
});

describe('loan form', () => {
	const base = {
		signedOn: '2026-12-01',
		principal: '120000000',
		returnType: 'percent_per_year' as const,
		rate: '12',
		returnAmount: '',
		count: '12',
		firstDueDate: '2027-01-01',
		notes: '',
	};

	test('a yearly rate is sent in basis points with the principal in minor units', () => {
		expect(loanTermsFrom(base).terms).toEqual({
			principalAmount: 12_000_000_000,
			returnType: 'percent_per_year',
			returnRateBps: 1200,
			installmentCount: 12,
			firstDueDate: '2027-01-01',
		});
	});

	test('a fixed return sends the amount and no rate', () => {
		const { terms } = loanTermsFrom({ ...base, returnType: 'fixed_amount', returnAmount: '6000000' });
		expect(terms).toMatchObject({ returnType: 'fixed_amount', returnAmount: 600_000_000 });
		expect(terms).not.toHaveProperty('returnRateBps');
	});

	test('the first due date must follow the signing date; the count is 1 to 120', () => {
		const { errors, terms } = loanTermsFrom({ ...base, firstDueDate: '2026-12-01', count: '0', rate: '12,345' });
		expect(terms).toBeNull();
		expect(errors).toEqual({ firstDueDate: 'order', count: 'invalid', rate: 'invalid' });
	});
});
