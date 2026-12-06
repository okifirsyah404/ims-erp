import { describe, expect, test } from 'bun:test';
import {
	formatBusinessDate,
	formatBusinessDateLong,
	formatDate,
	formatDateTime,
	formatNumber,
	humanizeIdentifier,
} from '../../src/lib/format';

describe('humanizeIdentifier', () => {
	test('converts snake_case to Title Case', () => {
		expect(humanizeIdentifier('customer_service')).toBe('Customer Service');
	});

	test('capitalizes single words', () => {
		expect(humanizeIdentifier('member')).toBe('Member');
	});

	test('converts kebab-case to Title Case', () => {
		expect(humanizeIdentifier('org-admin')).toBe('Org Admin');
	});

	test('handles multi-word snake_case', () => {
		expect(humanizeIdentifier('regional_manager_id')).toBe(
			'Regional Manager Id',
		);
	});

	test('collapses repeated separators and surrounding whitespace', () => {
		expect(humanizeIdentifier('  __weird--case__ ')).toBe('Weird Case');
	});

	test('passes already-humanized input through unchanged', () => {
		expect(humanizeIdentifier('Customer Service')).toBe('Customer Service');
	});

	test('falls back to a dash for empty, null and undefined', () => {
		expect(humanizeIdentifier('')).toBe('—');
		expect(humanizeIdentifier(null)).toBe('—');
		expect(humanizeIdentifier(undefined)).toBe('—');
	});
});

describe('U-8: one date and number format', () => {
	// 07:30 UTC is 14:30 in Asia/Jakarta (UTC+7).
	const instant = '2026-12-05T07:30:00.000Z';

	test('formatDate shows a short Jakarta date in the UI language', () => {
		expect(formatDate(instant, 'id')).toBe('5 Des 2026');
		expect(formatDate(instant, 'en')).toBe('5 Dec 2026');
		expect(formatDate(new Date(instant), 'id-ID')).toBe('5 Des 2026');
		expect(formatDate(Date.parse(instant), 'en-US')).toBe('5 Dec 2026');
	});

	test('formatDate uses the Jakarta day, not the UTC day', () => {
		// 18:00 UTC on 4 Dec is 01:00 on 5 Dec in Jakarta.
		expect(formatDate('2026-12-04T18:00:00.000Z', 'id')).toBe('5 Des 2026');
	});

	test('formatDate keeps a bare business date as is', () => {
		expect(formatDate('2026-12-05', 'id')).toBe('5 Des 2026');
	});

	test('formatDateTime shows date and 24-hour Jakarta time', () => {
		expect(formatDateTime(instant, 'id')).toBe('5 Des 2026 14.30');
		expect(formatDateTime(instant, 'en')).toBe('5 Dec 2026, 14:30');
	});

	test('formatBusinessDate shows the same short style; the long style is for print', () => {
		expect(formatBusinessDate('2026-12-05', 'id')).toBe('5 Des 2026');
		expect(formatBusinessDate('2026-12-05', 'en')).toBe('5 Dec 2026');
		expect(formatBusinessDateLong('2026-12-05', 'id')).toBe('5 Desember 2026');
	});

	test('formatNumber drops decimals when whole and keeps up to two otherwise', () => {
		expect(formatNumber(1500, 'id')).toBe('1.500');
		expect(formatNumber('2.50', 'id')).toBe('2,5');
		expect(formatNumber('3.14159', 'id')).toBe('3,14');
		expect(formatNumber(1500.25, 'en')).toBe('1,500.25');
		expect(formatNumber('10.000', 'en')).toBe('10');
	});

	test('empty or invalid input falls back to the dash placeholder', () => {
		for (const value of [null, undefined, '', 'not-a-date']) {
			expect(formatDate(value, 'id')).toBe('—');
			expect(formatDateTime(value, 'id')).toBe('—');
		}
		expect(formatBusinessDate(null)).toBe('—');
		expect(formatNumber(null)).toBe('—');
		expect(formatNumber('abc')).toBe('—');
	});
});
