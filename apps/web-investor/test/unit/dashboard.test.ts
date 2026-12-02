/**
 * Dashboard helpers: installment badges (paid / due / overdue), the
 * profit-sharing base step, and the year filter range.
 */
import { describe, expect, test } from 'bun:test';
import { dashboardYears, installmentBadge, profitSharingBase } from '@/lib/dashboard';

describe('installmentBadge', () => {
	test('paid, due and overdue', () => {
		expect(installmentBadge({ status: 'paid', overdue: false })).toBe('paid');
		expect(installmentBadge({ status: 'scheduled', overdue: false })).toBe('due');
		expect(installmentBadge({ status: 'scheduled', overdue: true })).toBe('overdue');
		expect(installmentBadge({ status: 'cancelled', overdue: true })).toBe('cancelled');
	});
});

describe('profitSharingBase', () => {
	test('profit after tax minus the loss carried in; the project-fund share is already in the profit (Q29)', () => {
		const breakdown = { profitAfterTax: 100_000_000, lossCarriedIn: 20_000_000, projectFundShare: 5_000_000 };
		expect(profitSharingBase({ breakdown })).toBe(80_000_000);
		expect(profitSharingBase({ breakdown: { ...breakdown, projectFundShare: 0 } })).toBe(80_000_000);
	});
});

describe('dashboardYears', () => {
	test('from the first year with data to this year, newest first', () => {
		expect(dashboardYears([2024, 2025], 2026)).toEqual([2026, 2025, 2024]);
	});

	test('this year alone without data', () => {
		expect(dashboardYears([], 2026)).toEqual([2026]);
	});
});
