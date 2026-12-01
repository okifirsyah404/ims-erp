import { describe, expect, test } from 'bun:test';

import { isHiddenPath, portalMenu, type TPortalMenuFacts } from '../../src/components/sidebar/portal-nav';

const urls = (facts: TPortalMenuFacts | null) => portalMenu(facts).flatMap((section) => section.items.map((item) => item.url));

const freelancer: TPortalMenuFacts = { freelance: true, hasActiveTask: true, hasProjects: true, hasOpenAdvance: false };
const officeWithTask: TPortalMenuFacts = { freelance: false, hasActiveTask: true, hasProjects: true, hasOpenAdvance: false };
const officeNoTask: TPortalMenuFacts = { freelance: false, hasActiveTask: false, hasProjects: false, hasOpenAdvance: false };

/** PK-10 (KL 6.2, KL-10): the menu follows the employee. */
describe('portal menu per employee (PK-10)', () => {
	test('a freelancer: no leave, overtime, schedule or payslips; wage recap, projects and advances', () => {
		const menu = urls(freelancer);
		for (const hidden of ['/leave', '/overtime', '/schedule', '/payslips']) expect(menu).not.toContain(hidden);
		for (const shown of ['/', '/attendance', '/reports', '/wages', '/projects', '/advances']) expect(menu).toContain(shown);
	});

	test('an office employee with a project task: advances and projects, no wage recap', () => {
		const menu = urls(officeWithTask);
		expect(menu).toEqual(expect.arrayContaining(['/leave', '/overtime', '/schedule', '/payslips', '/projects', '/advances']));
		expect(menu).not.toContain('/wages');
	});

	test('an office employee without a task: no advances and no projects', () => {
		const menu = urls(officeNoTask);
		expect(menu).not.toContain('/advances');
		expect(menu).not.toContain('/projects');
		expect(menu).toContain('/leave');
	});

	test('an open advance keeps the advance menu after the task is done (KL-10)', () => {
		expect(urls({ ...officeNoTask, hasOpenAdvance: true })).toContain('/advances');
	});

	test('travel claims follow the projects, a finished task included (M09-19)', () => {
		expect(urls(officeWithTask)).toContain('/claims');
		expect(urls({ ...officeNoTask, hasProjects: true })).toContain('/claims');
		expect(urls(officeNoTask)).not.toContain('/claims');
		expect(isHiddenPath(officeNoTask, '/claims')).toBe(true);
	});

	test('before the facts load, only the entries everyone has are shown', () => {
		const menu = urls(null);
		expect(menu).toContain('/attendance');
		expect(menu).not.toContain('/leave');
		expect(menu).not.toContain('/wages');
	});

	test('a hidden page opened by URL is recognised, nested paths included', () => {
		expect(isHiddenPath(freelancer, '/leave')).toBe(true);
		expect(isHiddenPath(freelancer, '/payslips/abc')).toBe(true);
		expect(isHiddenPath(freelancer, '/wages')).toBe(false);
		expect(isHiddenPath(officeNoTask, '/advances')).toBe(true);
		expect(isHiddenPath(officeNoTask, '/projects/123')).toBe(true);
		expect(isHiddenPath(officeNoTask, '/')).toBe(false);
	});
});
