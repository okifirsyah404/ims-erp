/**
 * Portal side of the travel limits (M09-19, BP-3, BP-4): the warning the form
 * shows must match what the server will flag.
 */
import { describe, expect, test } from 'bun:test';
import {
	checkTravelLimits,
	receiptProblem,
	receiptRequired,
	type TTravelLimitLine,
	type TTravelLimitRule,
} from '../../src/lib/travel-limits';
import { newTravelLine, travelLinesPayload, travelLinesReady, travelLinesTotal } from '../../src/lib/travel-lines';

const line = (patch: Partial<TTravelLimitLine>): TTravelLimitLine => ({
	expenseDate: '2026-12-01',
	travelCategory: 'other',
	nights: null,
	amount: 0,
	...patch,
});

describe('travel limits (BP-4)', () => {
	test('per line: only the amount above the limit is over', () => {
		const limits: TTravelLimitRule[] = [{ travelCategory: 'travel_ticket', unit: 'per_line', limitAmount: 50_000_000 }];
		expect(
			checkTravelLimits(
				[line({ travelCategory: 'travel_ticket', amount: 50_000_000 }), line({ travelCategory: 'travel_ticket', amount: 50_000_001 })],
				limits,
			),
		).toEqual([
			{ limitAmount: 50_000_000, isOverLimit: false },
			{ limitAmount: 50_000_000, isOverLimit: true },
		]);
	});

	test('per night: the limit times the nights; no nights counts as one', () => {
		const limits: TTravelLimitRule[] = [{ travelCategory: 'accommodation', unit: 'per_night', limitAmount: 30_000_000 }];
		const [threeNights, oneNight] = checkTravelLimits(
			[
				line({ travelCategory: 'accommodation', nights: 3, amount: 90_000_000 }),
				line({ travelCategory: 'accommodation', nights: null, amount: 30_000_001 }),
			],
			limits,
		);
		expect(threeNights).toEqual({ limitAmount: 90_000_000, isOverLimit: false });
		expect(oneNight).toEqual({ limitAmount: 30_000_000, isOverLimit: true });
	});

	test('per day: the lines of one category and date are summed; every line of that day is over', () => {
		const limits: TTravelLimitRule[] = [{ travelCategory: 'transport', unit: 'per_day', limitAmount: 20_000_000 }];
		const verdicts = checkTravelLimits(
			[
				line({ travelCategory: 'transport', amount: 15_000_000 }),
				line({ travelCategory: 'transport', amount: 10_000_000 }),
				line({ travelCategory: 'transport', expenseDate: '2026-12-02', amount: 10_000_000 }),
				line({ travelCategory: 'meal', amount: 99_000_000 }),
			],
			limits,
		);
		expect(verdicts.map((verdict) => verdict.isOverLimit)).toEqual([true, true, false, false]);
		expect(verdicts[0]?.limitAmount).toBe(20_000_000);
		expect(verdicts[3]?.limitAmount).toBeNull();
	});

	test('a category without a limit is never over', () => {
		expect(checkTravelLimits([line({ travelCategory: 'other', amount: 1_000_000_000 })], [])).toEqual([
			{ limitAmount: null, isOverLimit: false },
		]);
	});
});

describe('travel line drafts', () => {
	const limits = {
		mealAllowanceInTown: null,
		mealAllowanceOutOfTown: null,
		limits: [{ travelCategory: 'transport' as const, unit: 'per_line' as const, limitAmount: 10_000_000 }],
		updatedAt: null,
	};
	const receipt = new File(['x'], 'nota.jpg', { type: 'image/jpeg' });

	test('typed rupiah becomes sen; transport kind and nights only where they belong', () => {
		const line = { ...newTravelLine(), description: ' Bensin ', amount: '150000', receipt };
		const meal = { ...newTravelLine(), travelCategory: 'meal' as const, description: 'Makan tim', amount: '75000.5', nights: '2' };
		expect(travelLinesTotal([line, meal])).toBe(22_500_050);
		const { items, receipts } = travelLinesPayload([line, meal], limits);
		expect(items[0]).toMatchObject({ amount: 15_000_000, transportKind: 'fuel', nights: null, description: 'Bensin' });
		expect(items[1]).toMatchObject({ amount: 7_500_050, transportKind: null, nights: null, overLimitReason: null });
		expect(receipts).toEqual([receipt, null]);
	});

	test('ready only with a receipt (meals excepted) and a reason when over the limit', () => {
		const line = { ...newTravelLine(), description: 'Bensin', amount: '150000' };
		expect(travelLinesReady([line], limits)).toBe(false);
		expect(travelLinesReady([{ ...line, receipt }], limits)).toBe(false);
		expect(travelLinesReady([{ ...line, receipt, overLimitReason: 'Jarak lokasi jauh' }], limits)).toBe(true);
		expect(travelLinesReady([{ ...line, receipt, amount: '100000' }], limits)).toBe(true);
		expect(travelLinesReady([{ ...line, travelCategory: 'meal', amount: '50000' }], limits)).toBe(true);
		expect(travelLinesReady([{ ...line, travelCategory: 'accommodation', receipt, nights: '' }], limits)).toBe(false);
	});
});

describe('travel receipts (BP-3)', () => {
	test('every category but meal needs a receipt', () => {
		expect(receiptRequired('meal')).toBe(false);
		expect(receiptRequired('transport')).toBe(true);
		expect(receiptRequired('accommodation')).toBe(true);
	});

	test('JPG/PNG/WebP/PDF up to 10 MB', () => {
		expect(receiptProblem({ type: 'image/jpeg', size: 1024 })).toBeNull();
		expect(receiptProblem({ type: 'application/pdf', size: 10 * 1024 * 1024 })).toBeNull();
		expect(receiptProblem({ type: 'image/gif', size: 1024 })).toBe('type');
		expect(receiptProblem({ type: 'image/png', size: 10 * 1024 * 1024 + 1 })).toBe('size');
	});
});
