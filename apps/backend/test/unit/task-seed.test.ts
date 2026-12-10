import { describe, expect, test } from 'bun:test';
import { TASK_STATUSES } from '../../drizzle/schemas/task.schema';
import { DEMO_HR_TASKS } from '../../database/seeders/seed/task.seeder';

describe('U-15 demo employee tasks (task seeder, ADR-0035)', () => {
	test('every task state the page shows is seeded: to do with/without due, overdue, today, in progress, done, cancelled', () => {
		const open = DEMO_HR_TASKS.filter((task) => task.status === 'todo');
		expect(open.some((task) => task.dueInDays !== null && task.dueInDays > 0)).toBe(true);
		expect(open.some((task) => task.dueInDays !== null && task.dueInDays < 0)).toBe(true);
		expect(open.some((task) => task.dueInDays === 0)).toBe(true);
		expect(open.some((task) => task.dueInDays === null)).toBe(true);
		expect(new Set(DEMO_HR_TASKS.map((task) => task.status))).toEqual(new Set(TASK_STATUSES));
	});

	test('titles are unique anchors and fit the 200-character column', () => {
		const titles = DEMO_HR_TASKS.map((task) => task.title);
		expect(new Set(titles).size).toBe(titles.length);
		expect(titles.every((title) => title.length > 0 && title.length <= 200)).toBe(true);
	});
});
