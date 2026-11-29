/**
 * Portal side of the daily report window (B-44, LK-3): today and two days
 * back can be filed; older or future dates cannot; the saved time shows in
 * Jakarta time.
 */
import { describe, expect, test } from 'bun:test';
import { canFile, earliestFilingDate, filedAtTime, shiftBusinessDate } from '../../src/lib/work-report';

describe('daily report window (LK-3)', () => {
	test('today and two days back are open; three days back and tomorrow are not', () => {
		const today = '2026-11-25';
		expect(earliestFilingDate(today)).toBe('2026-11-23');
		expect(canFile('2026-11-25', today)).toBe(true);
		expect(canFile('2026-11-23', today)).toBe(true);
		expect(canFile('2026-11-22', today)).toBe(false);
		expect(canFile('2026-11-26', today)).toBe(false);
	});

	test('dates shift across month ends; the saved time is Jakarta time', () => {
		expect(shiftBusinessDate('2026-12-01', -2)).toBe('2026-11-29');
		expect(filedAtTime('2026-11-25T10:40:00.000Z')).toBe('17:40');
	});
});
