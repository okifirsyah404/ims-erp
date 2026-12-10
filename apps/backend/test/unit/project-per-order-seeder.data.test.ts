/**
 * Guard tests for the BE-3-6 demo deals (ERP-0328): every seeded order has
 * its project (created or joined), one project is without installation, one
 * renewal order joins an existing project, and the rows fit the CHECKs.
 */
import { describe, expect, test } from 'bun:test';
import { PROJECT_KIND_STAGES, PROJECT_KINDS } from '@drizzle/schemas/project.schema';
import { SALE_PROJECT_KINDS } from '@drizzle/schemas/sale.schema';
import { DEMO_DEALS, DEMO_TASKS, demoTotals } from '../../database/seeders/seed/project-per-order-demo.data';

describe('project per order demo data', () => {
	test('every order creates a project or joins one seeded before it', () => {
		const created: string[] = [];
		for (const deal of DEMO_DEALS) {
			expect(deal.projectCode === null).toBe(deal.joins !== null);
			if (deal.projectCode) created.push(deal.projectCode);
			else expect(created).toContain(deal.joins!);
		}
		expect(new Set(created).size).toBe(created.length);
	});

	test('one project without installation and one renewal that joins', () => {
		expect(DEMO_DEALS.filter((deal) => deal.projectCode && deal.kind === 'without_installation')).toHaveLength(1);
		expect(DEMO_DEALS.filter((deal) => deal.joins)).toHaveLength(1);
	});

	test('codes are unique anchors and amounts are integer minor units', () => {
		for (const key of ['quotationCode', 'orderCode'] as const) {
			const codes = DEMO_DEALS.map((deal) => deal[key]);
			expect(new Set(codes).size).toBe(codes.length);
			for (const code of codes) expect(code.length).toBeLessThanOrEqual(32);
		}
		for (const deal of DEMO_DEALS) {
			const { tax, grand } = demoTotals(deal.base);
			expect(Number.isInteger(tax) && Number.isInteger(grand)).toBe(true);
			expect(grand).toBe(deal.base + tax);
		}
	});

	test('kinds match both vocabularies and the checklists use only the stages of their kind', () => {
		expect([...SALE_PROJECT_KINDS]).toEqual([...PROJECT_KINDS]);
		for (const kind of PROJECT_KINDS) {
			for (const task of DEMO_TASKS[kind]) expect(PROJECT_KIND_STAGES[kind]).toContain(task.stage);
		}
	});
});
