import { describe, expect, test } from 'bun:test';
import { isOverdue } from '../../src/components/hr/employee-tasks-card';
import { taskBody } from '../../src/components/hr/task-form-dialog';

describe('U-15 HR task dialog and employee section', () => {
	test('the body trims text and sends empty fields as null', () => {
		expect(taskBody({ employeeId: 'e1', title: '  Rekap absensi ', description: '   ', dueDate: '' })).toEqual({
			employeeId: 'e1',
			title: 'Rekap absensi',
			description: null,
			dueDate: null,
		});
		expect(taskBody({ employeeId: 'e1', title: 'A', description: ' cek ', dueDate: '2026-12-10' })).toMatchObject({ description: 'cek', dueDate: '2026-12-10' });
	});

	test('only an open task past its due date is overdue', () => {
		const today = '2026-12-06';
		expect(isOverdue({ status: 'open', dueDate: '2026-12-05' }, today)).toBe(true);
		expect(isOverdue({ status: 'open', dueDate: '2026-12-06' }, today)).toBe(false);
		expect(isOverdue({ status: 'open', dueDate: null }, today)).toBe(false);
		expect(isOverdue({ status: 'done', dueDate: '2026-12-01' }, today)).toBe(false);
	});
});
