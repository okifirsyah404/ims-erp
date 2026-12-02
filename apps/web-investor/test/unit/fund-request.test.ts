/**
 * Money input → minor units for fund requests (ADR-0002, ADR-0032).
 *
 * The request form never multiplies by 100 itself: `MoneyInput` keeps a
 * canonical rupiah string and `checkRequestAmount` converts it with the shared
 * `toMinor`. These tests pin that chain and the withdrawal ceiling (decision 3).
 */
import { describe, expect, test } from 'bun:test';
import { canCancelRequest, checkRequestAmount } from '@/lib/fund-request';
import { formatMoneyDisplay, sanitizeMoney } from '@/lib/money-input';

describe('money input', () => {
	test('typed id-ID text becomes the canonical string and back', () => {
		expect(sanitizeMoney('1.500.000,5')).toBe('1500000.5');
		expect(sanitizeMoney('Rp 2.500.000')).toBe('2500000');
		expect(sanitizeMoney('1500000.25')).toBe('1500000.25');
		expect(sanitizeMoney('12,345')).toBe('12.34');
		expect(formatMoneyDisplay('1500000.5')).toBe('1.500.000,5');
		expect(formatMoneyDisplay('')).toBe('');
	});

	test('the canonical string converts to integer sen', () => {
		expect(checkRequestAmount(sanitizeMoney('Rp 2.500.000'))).toEqual({ ok: true, minor: 250_000_000 });
		expect(checkRequestAmount('1500000.5')).toEqual({ ok: true, minor: 150_000_050 });
	});

	test('empty, zero and nonsense are refused', () => {
		expect(checkRequestAmount('')).toEqual({ ok: false, problem: 'required' });
		expect(checkRequestAmount('0')).toEqual({ ok: false, problem: 'notPositive' });
		expect(checkRequestAmount('abc')).toEqual({ ok: false, problem: 'invalid' });
	});

	test('a withdrawal may not exceed what is available', () => {
		expect(checkRequestAmount('1000000', 100_000_000)).toEqual({ ok: true, minor: 100_000_000 });
		expect(checkRequestAmount('1000000.01', 100_000_000)).toEqual({ ok: false, problem: 'exceedsAvailable' });
	});
});

describe('cancel rule', () => {
	test('only a submitted portal request can be cancelled', () => {
		expect(canCancelRequest({ status: 'submitted', source: 'portal_request' })).toBe(true);
		expect(canCancelRequest({ status: 'approved', source: 'portal_request' })).toBe(false);
		expect(canCancelRequest({ status: 'submitted', source: 'owner_entry' })).toBe(false);
	});
});
