/**
 * Inventory authorization integration tests — stock, items, borrowing.
 *
 * Exercises the REAL Elysia pipeline for the inventory routes (erpGuard macro +
 * the inventory controllers + their services) through `app.handle()`, with
 * Better Auth and the repositories mocked at their seams.
 *
 * The point of this file is not the CRUD itself (covered by the service unit
 * tests) but the permission walls:
 * - `stock:*` / `stock_adjustment:*` gate the ledger and the adjustment chain;
 * - `asset:*` gates the item fleet and the custody flows;
 * - no organization role gained warehouse access (warehouses are
 *   application-admin-only, proved in `warehouse-authorization.test.ts`).
 *
 * ADR-0026 moved the product master and the warehouse estate to their own
 * modules, so the product/catalog authorization lives in
 * `product-authorization.test.ts` and this file keeps only what `inventory`
 * still owns: balances, movements, adjustments, items and borrowings.
 */
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { container } from 'tsyringe';
import { erpRoleGrants, erpStatements } from '@ims-erp/common';
import {
	fixture,
	installAuthMock,
	installPermissionResolverMock,
	resetFixture,
} from './test-app';

let app: Elysia<any, any, any, any, any, any>;
const availableUnitRequests: Array<{
	page: number;
	limit: number;
	organizationId: string;
	search?: string;
}> = [];

/** ERP-0250: what the borrower picker was asked for. */
const borrowerOptionRequests: Array<{ organizationId: string; type: string; search?: string }> = [];

const baseHeaders = (session?: string, org?: string): Headers => {
	const headers = new Headers({ 'content-type': 'application/json' });
	if (session) headers.set('x-test-session', session);
	if (org) headers.set('x-organization-id', org);
	return headers;
};

const jsonRequest = (
	method: string,
	path: string,
	session?: string,
	body?: unknown,
	org?: string,
): Request =>
	new Request(`http://localhost${path}`, {
		method,
		headers: baseHeaders(session, org),
		body: body === undefined ? undefined : JSON.stringify(body),
	});

beforeAll(async () => {
	installAuthMock();
	installPermissionResolverMock();

	// Import after mocks are installed (bun mock.module is hoist-sensitive).
	const { BorrowingController, BorrowingRequestController } = await import(
		'../../src/app/inventory/controllers/borrowing.controller'
	);
	const { ItemController } = await import(
		'../../src/app/inventory/controllers/item.controller'
	);
	const { ItemOperationsController } = await import(
		'../../src/app/inventory/controllers/item-operations.controller'
	);
	const {
		ITEM_SERVICE_TOKEN,
		ITEM_IMAGE_SERVICE_TOKEN,
		ITEM_REPOSITORY_TOKEN,
		ITEM_CUSTODY_SERVICE_TOKEN,
		MAINTENANCE_SERVICE_TOKEN,
		DISPOSAL_SERVICE_TOKEN,
		TOOL_SET_SERVICE_TOKEN,
		ITEM_DOCUMENT_SERVICE_TOKEN,
		BORROWING_REQUEST_SERVICE_TOKEN,
		BORROWING_SERVICE_TOKEN,
	} = await import('../../src/app/inventory/constants/di');
	const { erpGuard } = await import('../../src/authorization/elysia-auth');

	// The controllers mount for their guards; every token they resolve is a
	// stub, so a handler that the permission wall lets through (the `owner`
	// read) does not need a database. Nothing else gets past its grant.
	container.registerInstance(ITEM_SERVICE_TOKEN, {
		async paginate() {
			return { meta: { page: 1, limit: 20, total: 0, totalPages: 0 }, data: [] };
		},
		async listKinds() {
			return [];
		},
	} as never);
	container.registerInstance(ITEM_REPOSITORY_TOKEN, {} as never);
	// The photo service needs object storage; the wall under test is authorization.
	container.registerInstance(ITEM_IMAGE_SERVICE_TOKEN, {
		withImageUrl: (row: object) => ({ ...row, imageUrl: null }),
		withImages: async (row: object) => ({ ...row, imageUrl: null, images: [] }),
		list: async () => [],
		urlFor: () => null,
		async setImage() {
			return { imageUrl: null };
		},
	} as never);
	container.registerInstance(ITEM_CUSTODY_SERVICE_TOKEN, {} as never);
	container.registerInstance(MAINTENANCE_SERVICE_TOKEN, {} as never);
	container.registerInstance(DISPOSAL_SERVICE_TOKEN, {} as never);
	container.registerInstance(TOOL_SET_SERVICE_TOKEN, {} as never);
	container.registerInstance(ITEM_DOCUMENT_SERVICE_TOKEN, {} as never);
	// M06-1: the borrowable unit list is the one borrowing handler the wall lets
	// a technician/warehouse through to, so it answers one unit and records the
	// scope it was asked for.
	container.registerInstance(BORROWING_REQUEST_SERVICE_TOKEN, {
		async borrowerOptions(organizationId: string, type: string, search?: string) {
			borrowerOptionRequests.push({ organizationId, type, ...(search ? { search } : {}) });
			return [{ id: 'u-1', name: 'Bilal', detail: 'office' }];
		},
		async listAvailableUnits(request: (typeof availableUnitRequests)[number]) {
			availableUnitRequests.push(request);
			return {
				meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
				data: [
					{
						id: '00000000-0000-4000-8000-000000000001',
						code: 'AST-001',
						name: 'Drill',
						serialNumber: 'SN-1',
						warehouseId: '00000000-0000-4000-8000-0000000000aa',
						storageId: null,
						locationDescription: null,
						warehouseName: 'Main',
						storageName: null,
					},
				],
			};
		},
	} as never);
	container.registerInstance(BORROWING_SERVICE_TOKEN, {} as never);

	// `erpGuard` + the inventory controllers only: the guards refuse before a
	// handler runs, so most routes never reach a service. (Stock and
	// adjustments have their own suite in `stock-authorization`, with
	// repository doubles, because their handlers do reach a service.)
	app = new Elysia()
		.use(erpGuard())
		.use(ItemController.plugin())
		.use(ItemOperationsController.plugin())
		.use(BorrowingController.plugin())
		.use(BorrowingRequestController.plugin());
});

beforeEach(() => {
	resetFixture();
});

describe('inventory routes — authentication', () => {
	test('GET /items without a session returns 401', async () => {
		const response = await app.handle(jsonRequest('GET', '/inventory/items'));
		expect(response.status).toBe(401);
	});

	test('POST /items without a session returns 401', async () => {
		const response = await app.handle(
			jsonRequest('POST', '/inventory/items', undefined, {
				organizationId: fixture.orgA,
				name: 'X',
			}),
		);
		expect(response.status).toBe(401);
	});

	test('GET /inventory/borrowings without a session returns 401', async () => {
		const response = await app.handle(
			jsonRequest('GET', '/inventory/borrowings'),
		);
		expect(response.status).toBe(401);
	});
});

describe('inventory routes — organization scope', () => {
	test('a global admin without membership is refused (403, not bypass)', async () => {
		const response = await app.handle(
			jsonRequest('GET', '/inventory/items', 'globalAdmin'),
		);
		expect(response.status).toBe(403);
	});

	test('an owner reaches the inventory item list', async () => {
		const response = await app.handle(
			jsonRequest('GET', '/inventory/items', 'owner', undefined, fixture.orgA),
		);
		expect(response.status).toBe(200);
	});

	test('a member cannot create an item (403)', async () => {
		const response = await app.handle(
			jsonRequest(
				'POST',
				'/inventory/items',
				'member',
				{ organizationId: fixture.orgA, name: 'Blocked' },
				fixture.orgA,
			),
		);
		expect(response.status).toBe(403);
	});
});

describe('GET /inventory/borrowings/available-units (M06-1)', () => {
	const path = '/inventory/borrowings/available-units';
	const VALUE_KEYS = [
		'acquisitionCost',
		'bookValue',
		'salvageValue',
		'accumulatedDepreciation',
	];

	test('without a session returns 401', async () => {
		const response = await app.handle(jsonRequest('GET', path));
		expect(response.status).toBe(401);
	});

	test('a technician (no asset:read) gets the list, scoped to the session organization', async () => {
		availableUnitRequests.length = 0;
		const response = await app.handle(
			jsonRequest('GET', `${path}?search=drill`, 'technician', undefined, fixture.orgA),
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as { data: Array<Record<string, unknown>> };
		expect(body.data).toHaveLength(1);
		for (const key of VALUE_KEYS) expect(body.data[0]).not.toHaveProperty(key);
		expect(availableUnitRequests).toEqual([
			{ page: 1, limit: 20, search: 'drill', organizationId: fixture.orgA },
		]);
	});

	test('the warehouse role gets the list (asset_borrowing:create since M06-1)', async () => {
		const response = await app.handle(
			jsonRequest('GET', path, 'warehouse', undefined, fixture.orgA),
		);
		expect(response.status).toBe(200);
	});

	test('the route is not swallowed by /:id', async () => {
		// `/:id` would answer 400 (not a uuid) or 404, never the paginated list.
		const response = await app.handle(
			jsonRequest('GET', path, 'owner', undefined, fixture.orgA),
		);
		expect(response.status).toBe(200);
	});

	test('roles without asset_borrowing:create are refused (403)', async () => {
		for (const session of ['finance', 'member']) {
			const response = await app.handle(
				jsonRequest('GET', path, session, undefined, fixture.orgA),
			);
			expect({ session, status: response.status }).toEqual({ session, status: 403 });
		}
	});

	test('the limit is capped by the shared pagination contract', async () => {
		const response = await app.handle(
			jsonRequest('GET', `${path}?limit=500`, 'technician', undefined, fixture.orgA),
		);
		expect(response.status).not.toBe(200);
	});
});

describe('GET /inventory/borrowing-requests/borrower-options (ERP-0250)', () => {
	const path = '/inventory/borrowing-requests/borrower-options';

	test('without a session returns 401', async () => {
		const response = await app.handle(jsonRequest('GET', `${path}?type=user`));
		expect(response.status).toBe(401);
	});

	test('a technician (asset_borrowing:create, no customer:read) gets names, scoped to the session organization', async () => {
		borrowerOptionRequests.length = 0;
		const response = await app.handle(
			jsonRequest('GET', `${path}?type=user&search=bil`, 'technician', undefined, fixture.orgA),
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as { data: Array<Record<string, unknown>> };
		expect(body.data).toEqual([{ id: 'u-1', name: 'Bilal', detail: 'office' }]);
		expect(borrowerOptionRequests).toEqual([{ organizationId: fixture.orgA, type: 'user', search: 'bil' }]);
	});

	test('the route is not swallowed by /:id, and an unknown type is refused', async () => {
		const ok = await app.handle(jsonRequest('GET', `${path}?type=customer`, 'owner', undefined, fixture.orgA));
		expect(ok.status).toBe(200);
		const bad = await app.handle(jsonRequest('GET', `${path}?type=guest`, 'owner', undefined, fixture.orgA));
		expect(bad.status).not.toBe(200);
	});

	test('roles without asset_borrowing:create are refused (403)', async () => {
		for (const session of ['finance', 'member']) {
			const response = await app.handle(
				jsonRequest('GET', `${path}?type=user`, session, undefined, fixture.orgA),
			);
			expect({ session, status: response.status }).toEqual({ session, status: 403 });
		}
	});
});

describe('inventory routes — permission vocabulary', () => {
	test('no organization role holds any warehouse action', () => {
		for (const [role, grants] of Object.entries(erpRoleGrants)) {
			const warehouse = (grants as Record<string, readonly string[]>).warehouse;
			// `undefined` (never granted) or `[]` (explicitly emptied, as the
			// owner's blanket spread required) both mean "no access".
			expect({ role, actions: warehouse ?? [] }).toEqual({
				role,
				actions: [],
			});
		}
	});

	test('the warehouse statement still exists in the catalog', () => {
		// The vocabulary stays complete and typed even though no organization
		// role may hold it.
		for (const action of ['read', 'create', 'update', 'archive']) {
			expect(erpStatements.warehouse).toContain(action as never);
		}
	});

	test('the borrowing statement is granted to the request-issuing roles', () => {
		// P7-4: `sales_manager` is gone (its grants moved to `sales`) and the
		// freelancer now borrows tools too (KL-6).
		const roles = ['technician', 'sales', 'freelancer', 'warehouse'] as const;
		for (const role of roles) {
			const grants = erpRoleGrants[role] as Record<string, readonly string[]>;
			expect(grants.asset_borrowing).toBeDefined();
			expect(grants.asset_borrowing).toContain('read');
		}
	});

	test('a technician may request but may not issue a borrowing', () => {
		const technician = erpRoleGrants.technician as Record<
			string,
			readonly string[]
		>;
		expect(technician.asset_borrowing).toContain('create');
		expect(technician.asset_borrowing).not.toContain('issue');
	});

	test('the warehouse role may request (M06-1) and issue, but not approve', () => {
		const warehouse = erpRoleGrants.warehouse as Record<string, readonly string[]>;
		expect(warehouse.asset_borrowing).toContain('create');
		expect(warehouse.asset_borrowing).toContain('issue');
		expect(warehouse.asset_borrowing).not.toContain('approve');
		// No register access: the unit list is its only window on the assets.
		expect(warehouse.asset ?? []).not.toContain('read');
	});

	test('only management roles may mark a unit lost', () => {
		for (const role of ['owner', 'operations_manager'] as const) {
			const grants = erpRoleGrants[role] as Record<string, readonly string[]>;
			expect(grants.asset_borrowing).toContain('mark_lost');
		}
		const technician = erpRoleGrants.technician as Record<
			string,
			readonly string[]
		>;
		expect(technician.asset_borrowing).not.toContain('mark_lost');
	});

	test('the stock vocabulary keeps read, receive, issue and adjustment actions', () => {
		for (const action of ['read', 'receive', 'issue', 'transfer']) {
			expect(erpStatements.stock).toContain(action as never);
		}
		for (const action of ['read', 'create', 'submit', 'approve', 'post']) {
			expect(erpStatements.stock_adjustment).toContain(action as never);
		}
	});
});
