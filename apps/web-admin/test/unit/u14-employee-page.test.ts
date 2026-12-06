import { describe, expect, test } from 'bun:test';
import { businessDateOfInstant, personalDataBody, personalDataOf } from '../../src/components/account/personal-data-fields';
import { toggleRole } from '../../src/components/admin/role-checkboxes';
import { sameRoles } from '../../src/components/hr/employee-edit-form';
import { employmentTypeOptions, SELECTABLE_EMPLOYMENT_TYPES } from '../../src/lib/hr-api';

describe('U-14 role checkboxes', () => {
	test('ticking adds a role once, unticking removes it', () => {
		expect(toggleRole([], 'hr', true)).toEqual(['hr']);
		expect(toggleRole(['hr'], 'hr', true)).toEqual(['hr']);
		expect(toggleRole(['hr', 'finance'], 'hr', false)).toEqual(['finance']);
	});

	test('a role change is detected regardless of order', () => {
		expect(sameRoles(['hr', 'finance'], ['finance', 'hr'])).toBe(true);
		expect(sameRoles(['hr'], ['hr', 'finance'])).toBe(false);
	});
});

describe('U-14 personal data', () => {
	test('the API birth date (Jakarta midnight instant) becomes the business date', () => {
		expect(businessDateOfInstant('1995-02-28T17:00:00.000Z')).toBe('1995-03-01');
		expect(businessDateOfInstant(null)).toBe('');
	});

	test('unknown values read as not filled; empty fields are sent as null', () => {
		const value = personalDataOf({ gender: 'x', birthPlace: null, birthDate: null, maritalStatus: 'married' });
		expect(value).toEqual({ gender: null, birthPlace: '', birthDate: '', maritalStatus: 'married' });
		expect(personalDataBody({ ...value, birthPlace: '  ' })).toEqual({ gender: null, birthPlace: null, birthDate: null, maritalStatus: 'married' });
		expect(personalDataBody({ gender: 'female', birthPlace: ' Bandung ', birthDate: '1995-03-01', maritalStatus: null })).toEqual({
			gender: 'female',
			birthPlace: 'Bandung',
			birthDate: '1995-03-01',
			maritalStatus: null,
		});
	});
});

describe('U-14 hidden employment type (Dafrin 06/12)', () => {
	test('"outsourced" is not offered, except to an employee who already has it', () => {
		expect(SELECTABLE_EMPLOYMENT_TYPES).not.toContain('outsourced');
		expect(SELECTABLE_EMPLOYMENT_TYPES).toContain('freelance');
		expect(employmentTypeOptions('permanent')).not.toContain('outsourced');
		expect(employmentTypeOptions('outsourced')).toContain('outsourced');
	});
});
