import { describe, expect, test } from 'bun:test';
import { filterScheduleRows } from '../../src/routes/_authed/hr/schedule/index';

const rows = [
	{ employee: { id: '1', employeeCode: 'EMP-00001', fullName: 'Ami Harini' } },
	{ employee: { id: '2', employeeCode: 'DEMO-M097-FAHRI', fullName: 'Fahri' } },
];

describe('U-16 schedule grid search', () => {
	test('filters rows by name or code; blank keeps every row', () => {
		expect(filterScheduleRows(rows, 'fah').map((row) => row.employee.id)).toEqual(['2']);
		expect(filterScheduleRows(rows, 'emp-00001').map((row) => row.employee.id)).toEqual(['1']);
		expect(filterScheduleRows(rows, '  ')).toHaveLength(2);
		expect(filterScheduleRows(rows, 'zzz')).toEqual([]);
	});
});
