import { describe, expect, test } from 'bun:test';
import { matchesEmployee } from '../../src/components/hr/employee-combobox';

const fahri = { id: '1', employeeCode: 'DEMO-M097-FAHRI', fullName: 'Fahri' };
const ami = { id: '2', employeeCode: 'EMP-00001', fullName: 'Ami Ami Harini' };

describe('matchesEmployee (U-18)', () => {
	test('matches part of the name, case-insensitive', () => {
		expect(matchesEmployee(fahri, 'fah')).toBe(true);
		expect(matchesEmployee(ami, 'HARI')).toBe(true);
		expect(matchesEmployee(ami, 'bella')).toBe(false);
	});

	test('matches the employee code', () => {
		expect(matchesEmployee(ami, 'emp-00001')).toBe(true);
		expect(matchesEmployee(fahri, 'm097')).toBe(true);
	});

	test('every typed word must match somewhere (name or code)', () => {
		expect(matchesEmployee(fahri, 'fah 097')).toBe(true);
		expect(matchesEmployee(fahri, 'fah 001')).toBe(false);
	});

	test('blank or spaces only matches everyone', () => {
		expect(matchesEmployee(fahri, '')).toBe(true);
		expect(matchesEmployee(fahri, '   ')).toBe(true);
	});
});
