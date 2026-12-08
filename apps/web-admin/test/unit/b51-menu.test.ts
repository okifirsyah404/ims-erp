import { describe, expect, test } from 'bun:test';
import { erpRoleGrants, type ErpRoleName } from '@ims-erp/common';
import { filterNav, leafVisible } from '../../src/components/sidebar/filter-nav';
import { navSections } from '../../src/components/sidebar/nav-config';
import type { SidebarItem } from '../../src/components/sidebar/sidebar-item';
import { hasOnlyEmployeePortalRoles } from '../../src/lib/employee-portal-only';

/** Sidebar of one member holding `roles` (plus the base `member` role). */
function menuOf(roles: ErpRoleName[], options: { isOwner?: boolean; isPic?: boolean } = {}) {
	const held = [...roles, 'member' as const];
	const grants = new Set<string>();
	for (const role of held) {
		for (const [resource, actions] of Object.entries(erpRoleGrants[role] ?? {})) {
			for (const action of actions as string[]) grants.add(`${resource}.${action}`);
		}
	}
	const ctx = {
		can: (list: string[]) => list.every((p) => grants.has(p)),
		isAppAdmin: false,
		hasInternalRole: true,
		isOwner: options.isOwner ?? false,
		isPic: options.isPic ?? false,
		roles: held,
	};
	const leaves = (items: SidebarItem[]): SidebarItem[] =>
		items.flatMap((item) => (item.items ? leaves(item.items) : [item]));
	return {
		ctx,
		keys: filterNav(navSections, ctx).flatMap((section) => leaves(section.items)).map((i) => i.titleKey),
	};
}

const leafByKey = (key: string): SidebarItem => {
	const all = (items: SidebarItem[]): SidebarItem[] =>
		items.flatMap((item) => (item.items ? all(item.items) : [item]));
	const found = navSections.flatMap((section) => all(section.items)).find((i) => i.titleKey === key);
	if (!found) throw new Error(`no nav leaf ${key}`);
	return found;
};

describe('B-51 menu clean-up', () => {
	test('B51-1: Templates is out of the menu for everyone, the page stays reachable', () => {
		expect(menuOf(['owner'], { isOwner: true }).keys).not.toContain('item.templates');
		const owner = menuOf(['owner'], { isOwner: true });
		expect(leafVisible(leafByKey('item.templates'), owner.ctx)).toBe(true);
	});

	test('B51-2: Project budgets only with project costs', () => {
		expect(menuOf(['finance']).keys).toContain('item.projectBudgets');
		expect(menuOf(['project_manager']).keys).toContain('item.projectBudgets');
		for (const role of ['technician', 'customer_service', 'operations_manager'] as const) {
			expect(menuOf([role]).keys).not.toContain('item.projectBudgets');
		}
	});

	test('B51-3: document settings are owner-only', () => {
		const owner = menuOf(['owner'], { isOwner: true }).keys;
		expect(owner).toContain('item.documentSettings');
		for (const role of ['sales', 'finance', 'warehouse'] as const) {
			expect(menuOf([role]).keys).not.toContain('item.documentSettings');
		}
	});

	test('WA-4-1 (ADR-0034, replaces B51-6): every staff member reaches API Keys', () => {
		for (const role of ['owner', 'sales', 'finance', 'warehouse'] as const) {
			expect(menuOf([role], { isOwner: role === 'owner' }).keys).toContain('item.apiKeys');
		}
	});

	test('B51-4: term templates only for those who create POs', () => {
		expect(menuOf(['purchasing']).keys).toContain('item.termTemplates');
		expect(menuOf(['warehouse']).keys).not.toContain('item.termTemplates');
		expect(menuOf(['operations_manager']).keys).not.toContain('item.termTemplates');
	});

	test('B51-5: warehouse-only users do not get SO/PO in the menu; mixed roles keep them', () => {
		const warehouse = menuOf(['warehouse']);
		expect(warehouse.keys).not.toContain('item.salesOrders');
		expect(warehouse.keys).not.toContain('item.purchaseOrders');
		expect(warehouse.keys).toContain('item.deliveryNotes');
		expect(warehouse.keys).toContain('item.goodsReceipts');
		// Menu only: the route guard still opens the pages from a form link.
		expect(leafVisible(leafByKey('item.salesOrders'), warehouse.ctx)).toBe(
			warehouse.ctx.can(['sales_order.read']),
		);
		expect(menuOf(['sales', 'warehouse']).keys).toContain('item.salesOrders');
	});

	test('menu sizes per role match the reviewed table (2.2b)', () => {
		// The table counts the Warehouses entry, which a warehouse PIC gets (ADR-0017).
		// U-25 (RU-21): the three signature leaves became one Signatures entry (-2 each).
		// ERP-0301 (ADR-0034): WhatsApp AI (Conversations, FAQ) removed: sales,
		// customer service and marketing -2 each; Website Catalog moved into the
		// product detail (WA-5-2): sales and marketing -1 more. API Keys moved to
		// Integrations for every staff member (WA-4-1): +1 for every role. Webhooks
		// need integration:manage (WA-4-4): marketing -1. API Docs is open to every
		// staff member (WA-4-2): +1 for every role; MCP is integration:manage only.
		// WA-8-8 / WA-8-9 (ERP-0322): receive and issue left the menu for dialogs
		// on the Stock page (-2 for the warehouse role).
		// WA-3-1 (ERP-0330): the Warranty leaf left the menu (-1 with project.read)
		// and the three Subscription leaves became one Settings leaf, Licence
		// applications (-2 with license.read).
		expect(menuOf(['warehouse'], { isPic: true }).keys).toHaveLength(18);
		expect(menuOf(['operations_manager']).keys).toHaveLength(24);
		expect(menuOf(['sales']).keys).toHaveLength(17);
		expect(menuOf(['purchasing']).keys).toHaveLength(20);
		expect(menuOf(['project_manager']).keys).toHaveLength(18);
		expect(menuOf(['customer_service']).keys).toHaveLength(10);
		expect(menuOf(['hr']).keys).toHaveLength(15);
		expect(menuOf(['marketing']).keys).toHaveLength(10);
		expect(menuOf(['finance']).keys).toHaveLength(59);
		expect(menuOf(['freelancer']).keys).toHaveLength(8);
	});
});

describe('B-51 B51-7 employee-portal-only roles', () => {
	test('technician and/or freelancer only (base member aside)', () => {
		expect(hasOnlyEmployeePortalRoles(['member,technician'], false)).toBe(true);
		expect(hasOnlyEmployeePortalRoles(['freelancer,member'], false)).toBe(true);
		expect(hasOnlyEmployeePortalRoles(['technician,freelancer'], false)).toBe(true);
	});

	test('another role, an app admin, or no role keeps web-admin', () => {
		expect(hasOnlyEmployeePortalRoles(['project_manager,technician,warehouse'], false)).toBe(false);
		expect(hasOnlyEmployeePortalRoles(['technician'], true)).toBe(false);
		expect(hasOnlyEmployeePortalRoles(['member'], false)).toBe(false);
		expect(hasOnlyEmployeePortalRoles([], false)).toBe(false);
	});
});
