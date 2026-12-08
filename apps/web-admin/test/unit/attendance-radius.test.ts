import { describe, expect, test } from 'bun:test';

import {
	DEFAULT_ATTENDANCE_RADIUS_METERS,
	formatRadius,
	MAX_ATTENDANCE_RADIUS_METERS,
	radiusFromMeters,
	radiusToMeters,
	validateRadius,
} from '../../src/lib/attendance-radius';

describe('attendance radius helpers (WA-3-1)', () => {
	test('mirrors the backend default and maximum', () => {
		expect(DEFAULT_ATTENDANCE_RADIUS_METERS).toBe(50);
		expect(MAX_ATTENDANCE_RADIUS_METERS).toBe(10_000);
	});

	test('metres pass through, km are multiplied by 1000', () => {
		expect(radiusToMeters({ value: '50', unit: 'm' })).toBe(50);
		expect(radiusToMeters({ value: '1', unit: 'km' })).toBe(1000);
		expect(radiusToMeters({ value: '1.5', unit: 'km' })).toBe(1500);
		expect(radiusToMeters({ value: ' 2 ', unit: 'km' })).toBe(2000);
	});

	test('rounds to whole metres and accepts a decimal comma', () => {
		expect(radiusToMeters({ value: '0.0754', unit: 'km' })).toBe(75);
		expect(radiusToMeters({ value: '0,0755', unit: 'km' })).toBe(76);
		expect(radiusToMeters({ value: '49.6', unit: 'm' })).toBe(50);
		expect(radiusToMeters({ value: '12.4', unit: 'm' })).toBe(12);
	});

	test('empty or non-numeric text has no metres', () => {
		expect(radiusToMeters({ value: '', unit: 'm' })).toBeNull();
		expect(radiusToMeters({ value: 'abc', unit: 'km' })).toBeNull();
	});

	test('a stored value opens in km only when it is a whole number of km', () => {
		expect(radiusFromMeters(50)).toEqual({ value: '50', unit: 'm' });
		expect(radiusFromMeters(1000)).toEqual({ value: '1', unit: 'km' });
		expect(radiusFromMeters(10_000)).toEqual({ value: '10', unit: 'km' });
		expect(radiusFromMeters(1500)).toEqual({ value: '1500', unit: 'm' });
	});

	test('round trip keeps the metres', () => {
		for (const meters of [1, 50, 999, 1000, 1500, 2000, 10_000]) {
			expect(radiusToMeters(radiusFromMeters(meters))).toBe(meters);
		}
	});

	test('validation: required, number, more than 0 after rounding, at most the maximum', () => {
		expect(validateRadius({ value: '', unit: 'm' })).toBe('required');
		expect(validateRadius({ value: 'x', unit: 'm' })).toBe('invalid');
		expect(validateRadius({ value: '0', unit: 'm' })).toBe('min');
		expect(validateRadius({ value: '-5', unit: 'm' })).toBe('min');
		expect(validateRadius({ value: '0.0004', unit: 'km' })).toBe('min');
		expect(validateRadius({ value: '10', unit: 'km' })).toBeNull();
		expect(validateRadius({ value: '10.001', unit: 'km' })).toBe('max');
		expect(validateRadius({ value: '10001', unit: 'm' })).toBe('max');
		expect(validateRadius({ value: '50', unit: 'm' })).toBeNull();
	});

	test('display uses m below 1000 and km from 1000', () => {
		expect(formatRadius(50, 'en')).toBe('50 m');
		expect(formatRadius(1000, 'en')).toBe('1 km');
		expect(formatRadius(1500, 'en')).toBe('1.5 km');
		expect(formatRadius(1500, 'id')).toBe('1,5 km');
	});
});
