/**
 * Investor menu (ERP-0254): every page has a nav leaf, so the route guard
 * checks its permission; owner-only pages stay hidden from finance and the
 * whole group from roles without investor permissions.
 */
import { describe, expect, test } from 'bun:test';

import { filterNav, findNavLeaf, type NavContext } from '../../src/components/sidebar/filter-nav';
import { navSections } from '../../src/components/sidebar/nav-config';
import type { Permission } from '../../src/lib/permissions';

const ctx = (granted: Permission[]): NavContext => ({
	can: (list) => list.every((permission) => granted.includes(permission)),
	isAppAdmin: false,
	hasInternalRole: true,
	isOwner: false,
	isPic: false,
});

const investorUrls = (granted: Permission[]) =>
	filterNav(navSections, ctx(granted))
		.flatMap((section) => section.items)
		.filter((item) => item.url === '/finance/investors')
		.flatMap((item) => (item.items ?? []).map((child) => child.url));

/** The finance grant of the spec (read and pay, plan section 4.5). */
const FINANCE: Permission[] = [
	'investor.read',
	'capital_deposit.read',
	'capital_deposit.post',
	'capital_commitment.read',
	'profit_distribution.read',
	'profit_distribution.pay',
	'fund_allocation.read',
	'investor_report.read',
];

describe('investor nav', () => {
	test('detail pages fall under their list menu', () => {
		expect(findNavLeaf(navSections, '/finance/investors/registry/abc')?.permission).toBe('investor.read');
		expect(findNavLeaf(navSections, '/finance/investors/profit-sharing/abc')?.permission).toBe('profit_distribution.read');
		expect(findNavLeaf(navSections, '/finance/investors/profit-sharing/settings')?.permission).toBe('profit_distribution.calculate');
		expect(findNavLeaf(navSections, '/finance/investors/requests')?.permission).toBe('capital_deposit.verify');
	});

	test('every investor leaf has a "what is this for" hint (RF-28)', () => {
		const group = navSections.flatMap((section) => section.items).find((item) => item.url === '/finance/investors');
		expect(group?.items?.length).toBe(7);
		expect(group?.items?.every((item) => Boolean(item.hintKey))).toBe(true);
	});

	test('finance sees the read and pay pages, not the owner-only ones', () => {
		expect(investorUrls(FINANCE)).toEqual([
			'/finance/investors/registry',
			'/finance/investors/payables',
			'/finance/investors/project-funds',
			'/finance/investors/profit-sharing',
			'/finance/investors/reports',
		]);
	});

	test('a role without investor permissions gets no investor group', () => {
		expect(investorUrls(['invoice.read', 'cash_bank.read'])).toEqual([]);
	});
});
