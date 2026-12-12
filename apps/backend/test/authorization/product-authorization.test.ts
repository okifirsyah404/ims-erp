/**
 * Product authorization integration tests.
 *
 * Exercises the REAL Elysia pipeline for the product routes (`erpGuard` macro +
 * `ProductController` + `ProductService`, plus the listing/category controllers)
 * through `app.handle()`, with Better Auth mocked at its seam and the product
 * module's repositories stubbed at theirs.
 *
 * ADR-0026 moved the product master out of `inventory`, so this suite owns the
 * product half of what used to be `inventory-authorization.test.ts`:
 * - `product:*` is the gate on every product route;
 * - tenant scope comes from the session, never from the body;
 * - the public catalog path is not shadowed by the admin `/products/:id` route;
 * - stock/items/borrowings stay in `inventory-authorization.test.ts`.
 *
 * ERP-0317 (BE-9-1) adds the unit sub-resource of products and the component
 * and material catalog routes of `inventory`, each over a stub service.
 */
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { container } from 'tsyringe';
import { AuditWriterDouble } from '../helpers/audit-writer-double';
import {
	fixture,
	installAuthMock,
	installPermissionResolverMock,
	resetFixture,
} from './test-app';
import type { IProductRepository } from '../../src/app/product/contracts/product.repository.interface';
import type {
	TProductCategorySelect,
	TProductModelSelect as TProductSelect,
} from '@drizzle/schemas/product.schema';

let app: Elysia<any, any, any, any, any, any>;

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

/** Minimal product row so the list endpoint has something to return. */
/** Object storage the listing and category services need (ERP-0333); stores nothing. */
const storage = { put: async () => {}, presignGet: (key: string) => `https://storage.local/${key}` };

function seedRow(organizationId: string): TProductSelect {
	return {
		id: '01920000-0000-7000-8000-000000000001',
		organizationId,
		code: 'PRD-00001',
		sku: 'CTRL-01',
		name: 'Door controller',
		description: null,
		productCategoryId: null,
		brand: null,
		specification: null,
		isActive: true,
		createdBy: null,
		unitLabel: 'pcs',
		warrantyMonths: null,
		barcode: null,
		sellingPrice: 0,
		purchasePrice: 0,
		currencyCode: 'IDR',
		imageObjectKey: null,
		slug: null,
		isPublished: false,
		publishedAt: null,
		listingSpecs: null,
		priceMode: 'list',
		priceCaption: null,
		outOfStockMode: 'request',
		leadTimeLabel: null,
		applications: [],
		popularity: 0,
		websiteSummary: null,
		websiteFeatures: [],
		websiteSpecs: [],
		websiteDatasheetObjectKey: null,
		isFeatured: false,
		createdAt: new Date(0),
		updatedAt: null,
		deletedAt: null,
	};
}

beforeAll(async () => {
	installAuthMock();
	installPermissionResolverMock();

	const rows = [seedRow(fixture.orgA)];

	const productRepository: IProductRepository = {
		ranges: async () => ({ maxSellingPrice: 0, maxStock: 0 }),
		async paginate(request) {
			return {
				meta: {
					page: request.page,
					limit: request.limit,
					total: rows.length,
					totalPages: 1,
				},
				data: rows.map((row) => ({ ...row, categoryName: null, unitsInStock: 0 })),
			};
		},
		async findById(id) {
			return rows.find((row) => row.id === id) ?? null;
		},
		async findActiveByIds(ids) {
			return rows.filter((row) => ids.includes(row.id) && row.isActive);
		},
		async findBySku(organizationId, sku) {
			return (
				rows.find(
					(row) => row.organizationId === organizationId && row.sku === sku,
				) ?? null
			);
		},
		async create(data, code) {
			const row = seedRow(data.organizationId ?? fixture.orgA);
			row.code = code;
			rows.push(row);
			return row;
		},
		async update(id, data) {
			const row = rows.find((candidate) => candidate.id === id);
			if (!row) return null;
			Object.assign(row, data);
			return row;
		},
		async archive(id) {
			const row = rows.find((candidate) => candidate.id === id);
			if (!row) return null;
			row.deletedAt = new Date();
			return row;
		},
		async findByIds(ids) {
			return rows.filter((row) => ids.includes(row.id));
		},
		async searchByNameOrSku() {
			return [];
		},
		async listListed() {
			return rows.filter((row) => row.slug !== null);
		},
		async listPublished() {
			return rows.filter((row) => row.slug !== null && row.isPublished);
		},
		async findBySlug(slug) {
			return rows.find((row) => row.slug === slug) ?? null;
		},
		async findPublishedBySlug(slug) {
			return (
				rows.find(
					(row) => row.slug === slug && row.isPublished && row.isActive,
				) ?? null
			);
		},
	};

	// Import after mocks are installed (bun mock.module is hoist-sensitive).
	const {
		PRODUCT_REPOSITORY_TOKEN,
		PRODUCT_CATEGORY_REPOSITORY_TOKEN,
		PRODUCT_SERVICE_TOKEN,
		PRODUCT_IMAGE_SERVICE_TOKEN,
		PRODUCT_COMPONENT_SERVICE_TOKEN,
		PRODUCT_LISTING_SERVICE_TOKEN,
		PRODUCT_CATEGORY_SERVICE_TOKEN,
		PRODUCT_NUMBERING_SERVICE_TOKEN,
		PRODUCT_INVENTORY_PORT_TOKEN,
		PRODUCT_UNIT_SERVICE_TOKEN,
		INSTALLED_COMPONENT_SERVICE_TOKEN,
		EXPORTED_PRODUCT_SERVICE_TOKEN,
	} = await import('../../src/app/product/constants/di');
	const { COMPONENT_MODEL_SERVICE_TOKEN, COMPONENT_UNIT_SERVICE_TOKEN, MATERIAL_SERVICE_TOKEN } = await import(
		'../../src/app/inventory/constants/di'
	);
	const { ProductUnitController } = await import('../../src/app/product/controllers/product-unit.controller');
	const { ComponentModelController } = await import('../../src/app/inventory/controllers/component-model.controller');
	const { MaterialController } = await import('../../src/app/inventory/controllers/material.controller');
	const { ProductService } = await import(
		'../../src/app/product/services/product.service'
	);
	const { ExportedProductService } = await import(
		'../../src/app/product/services/exported-product.service'
	);
	const { ProductListingService } = await import(
		'../../src/app/product/services/product-listing.service'
	);
	const { ProductCategoryService } = await import(
		'../../src/app/product/services/product-category.service'
	);	const { ProductController } = await import(
		'../../src/app/product/controllers/product.controller'
	);
	const { ProductListingController } = await import(
		'../../src/app/product/controllers/product-listing.controller'
	);
	const { ProductCategoryController } = await import(
		'../../src/app/product/controllers/product-category.controller'
	);
	const { PublicCatalogController } = await import(
		'../../src/app/product/controllers/public-catalog.controller'
	);
	const { erpGuard } = await import('../../src/authorization/elysia-auth');

	// One in-memory category store, shared by the export facade and the category
	// service: no category is involved in this suite, but the facade is what
	// `ProductService` asks before writing a SKU or a category.
	const categoryRows: TProductCategorySelect[] = [];
	const categoryRepository = {
		async list() {
			return categoryRows;
		},
		async findById(id: string) {
			return categoryRows.find((row) => row.id === id) ?? null;
		},
		async findBySlug(slug: string) {
			return categoryRows.find((row) => row.slug === slug) ?? null;
		},
		async create() {
			throw new Error('not used in this suite');
		},
		async update() {
			return null;
		},
		async archive() {
			return null;
		},
		async countLiveProducts() {
			return 0;
		},
	};

	// ADR-0036: components and materials are `inventory` catalogs, read
	// through a port so the product/inventory facades do not close a
	// constructor cycle. No component or material exists in this suite.
	const inventoryPort = {
		catalogItemsByIds: async () => [],
		catalogItemBySku: async () => null,
		searchCatalogIds: async () => [],
		componentUnitsByIds: async () => [],
		searchComponentUnitIds: async () => [],
		installComponentUnit: async () => false,
		releaseComponentUnit: async () => false,
	};
	const exported = new ExportedProductService(
		productRepository,
		categoryRepository,
		inventoryPort,
	);
	// Units are covered by their own unit tests; the routes record what reached them.
	const unitService = {
		list: async (_modelId: string, query: { page: number; limit: number }) => ({
			meta: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
			data: [],
		}),
		get: async () => ({ id: 'unit' }),
		add: async (modelId: string, body: unknown, canSeeCost: boolean) => {
			reached.push({ route: 'add', modelId, body, canSeeCost });
			return { id: 'unit' };
		},
		update: async () => ({ id: 'unit' }),
		assertNewUnit: async () => undefined,
		createUnit: async () => null,
		countLive: async () => 0,
	};
	const catalogService = {
		paginate: async (query: { page: number; limit: number }) => ({
			meta: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
			data: [],
		}),
		create: async (data: { organizationId: string | null }) => {
			reached.push({ route: 'catalogCreate', body: data });
			return { id: 'created', ...data };
		},
	};

	container.register(PRODUCT_REPOSITORY_TOKEN, { useValue: productRepository });
	container.registerInstance(PRODUCT_CATEGORY_REPOSITORY_TOKEN, categoryRepository as never);
	container.registerInstance(PRODUCT_INVENTORY_PORT_TOKEN, inventoryPort as never);
	container.registerInstance(PRODUCT_UNIT_SERVICE_TOKEN, unitService as never);
	// BE-10-1: installs are covered by their unit tests; the routes record what reached them.
	container.registerInstance(INSTALLED_COMPONENT_SERVICE_TOKEN, {
		list: async (_modelId: string, _unitId: string, query: { page: number; limit: number }) => ({
			meta: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
			data: [],
		}),
		install: async (modelId: string, unitId: string, body: unknown, actor: { userId: string }) => {
			reached.push({ route: 'install', modelId, unitId, body, userId: actor.userId });
			return { id: 'install' };
		},
		remove: async (modelId: string, unitId: string, installId: string, body: unknown) => {
			reached.push({ route: 'remove', modelId, unitId, installId, body });
			return { id: 'install' };
		},
	} as never);
	container.registerInstance(COMPONENT_MODEL_SERVICE_TOKEN, catalogService as never);
	container.registerInstance(COMPONENT_UNIT_SERVICE_TOKEN, unitService as never);
	container.registerInstance(MATERIAL_SERVICE_TOKEN, catalogService as never);
	container.registerInstance(EXPORTED_PRODUCT_SERVICE_TOKEN, exported as never);
	container.registerInstance(PRODUCT_NUMBERING_SERVICE_TOKEN, {
		next: async (
			_codeType: string,
			_tx?: unknown,
			_date?: Date,
		): Promise<string> => 'PRD-00001',
	} as never);
	// Photos are not part of the authorization suite.
	container.registerInstance(PRODUCT_IMAGE_SERVICE_TOKEN, {
		withImageUrl: (row: object) => ({ ...row, imageUrl: null }),
		withImages: async (row: object) => ({ ...row, imageUrl: null, images: [] }),
		list: async () => [],
		urlFor: () => null,
	} as never);
	// The composition is covered by its own unit test.
	container.registerInstance(PRODUCT_COMPONENT_SERVICE_TOKEN, {
		list: async () => [],
		replace: async () => [],
	} as never);
	container.registerInstance(
		PRODUCT_SERVICE_TOKEN,
		new ProductService(
			productRepository,
			exported,
			new AuditWriterDouble(),
			{ next: async () => 'PRD-00001' },
			unitService as never,
		) as never,
	);
	container.registerInstance(
		PRODUCT_CATEGORY_SERVICE_TOKEN,
		new ProductCategoryService(categoryRepository, exported, storage as never) as never,
	);
	container.registerInstance(
		PRODUCT_LISTING_SERVICE_TOKEN,
		new ProductListingService(
			productRepository,
			categoryRepository,
			{ countInStock: async () => new Map<string, number>() },
			{ urlFor: () => null, list: async () => [] },
			{ listApplications: async () => [] },
			storage as never,
		) as never,
	);

	app = new Elysia()
		.use(erpGuard())
		// Mount order mirrors `productModule()`: the static public catalog path
		// must never be shadowed by `/products/:id`.
		.use(PublicCatalogController.plugin())
		.use(ProductController.plugin())
		.use(ProductListingController.plugin())
		.use(ProductCategoryController.plugin())
		.use(ProductUnitController.plugin())
		.use(ComponentModelController.plugin())
		.use(MaterialController.plugin());
});

/** What reached the stub unit/catalog services (route, ids, parsed body). */
const reached: Array<{ route: string; modelId?: string; body: unknown; canSeeCost?: boolean; unitId?: string; installId?: string; userId?: string }> = [];

beforeEach(() => {
	resetFixture();
	reached.length = 0;
});

describe('product routes — authentication', () => {
	test('GET /products without a session returns 401', async () => {
		const response = await app.handle(jsonRequest('GET', '/products'));
		expect(response.status).toBe(401);
	});

	test('POST /products without a session returns 401', async () => {
		const response = await app.handle(
			jsonRequest('POST', '/products', undefined, {
				organizationId: fixture.orgA,
				sku: 'X',
				name: 'X',
			}),
		);
		expect(response.status).toBe(401);
	});
});

describe('product routes — organization scope', () => {
	test('a global admin without membership is refused (403, not bypass)', async () => {
		const response = await app.handle(
			jsonRequest('GET', '/products', 'globalAdmin'),
		);
		expect(response.status).toBe(403);
	});

	test('an owner can read products', async () => {
		const response = await app.handle(
			jsonRequest('GET', '/products', 'owner', undefined, fixture.orgA),
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as { data: unknown[] };
		expect(body.data).toHaveLength(1);
	});

	test('an owner can create a product and it is pinned to their organization', async () => {
		const response = await app.handle(
			jsonRequest(
				'POST',
				'/products',
				'owner',
				{
					organizationId: fixture.orgA,
					sku: 'NEW-01',
					name: 'New controller',
				},
				fixture.orgA,
			),
		);
		expect(response.status).toBe(201);
		const body = (await response.json()) as {
			data: { organizationId: string | null };
		};
		expect(body.data.organizationId).toBe(fixture.orgA);
	});

	test('a member cannot create a product (403)', async () => {
		const response = await app.handle(
			jsonRequest(
				'POST',
				'/products',
				'member',
				{
					organizationId: fixture.orgA,
					sku: 'M-01',
					name: 'Blocked',
				},
				fixture.orgA,
			),
		);
		expect(response.status).toBe(403);
	});
});

describe('product routes — validation', () => {
	test('rejects the removed productKind field with 400 (strict body, ADR-0036)', async () => {
		const response = await app.handle(
			jsonRequest(
				'POST',
				'/products',
				'owner',
				{
					organizationId: fixture.orgA,
					sku: 'BAD',
					name: 'Bad kind',
					productKind: 'spaceship',
				},
				fixture.orgA,
			),
		);
		expect(response.status).toBe(400);
	});

	test('rejects an invalid uuid path param with 400', async () => {
		const response = await app.handle(
			jsonRequest(
				'GET',
				'/products/not-a-uuid',
				'owner',
				undefined,
				fixture.orgA,
			),
		);
		expect(response.status).toBe(400);
	});
});

describe('product routes — catalog surfaces', () => {
	test('the public catalog path is not shadowed by /products/:id', async () => {
		// `GET /products/public/v1/catalog/categories` must never be parsed as a
		// product id: the static prefix wins over the `:id` parameter, so the
		// request reaches the API-key guard instead of failing uuid parsing.
		const withSession = await app.handle(
			jsonRequest(
				'GET',
				'/products/public/v1/catalog/categories',
				'owner',
				undefined,
				fixture.orgA,
			),
		);
		expect(withSession.status).toBe(401);

		const anonymous = await app.handle(
			jsonRequest('GET', '/products/public/v1/catalog/categories'),
		);
		expect(anonymous.status).toBe(401);
	});

	test('the admin listing surface is gated on catalog:*', async () => {
		// `finance` holds no `catalog:*` grant: the wall refuses before the
		// handler runs.
		const response = await app.handle(
			jsonRequest('GET', '/product-listings', 'finance', undefined, fixture.orgA),
		);
		expect(response.status).toBe(403);
	});

	test('product categories ride the product permissions', async () => {
		const read = await app.handle(
			jsonRequest('GET', '/product-categories', 'owner', undefined, fixture.orgA),
		);
		expect(read.status).toBe(200);

		const denied = await app.handle(
			jsonRequest('GET', '/product-categories', 'member', undefined, fixture.orgA),
		);
		expect(denied.status).toBe(403);
	});
});

const PRODUCT_ID = '01920000-0000-7000-8000-000000000001';
const WAREHOUSE_ID = '01920000-0000-7000-8000-0000000000aa';
const UNIT_ID = '01920000-0000-7000-8000-0000000000bb';

describe('product unit routes (BE-9-1)', () => {
	test('GET /products/:id/units needs a session (401) and product:read', async () => {
		expect((await app.handle(jsonRequest('GET', `/products/${PRODUCT_ID}/units`))).status).toBe(401);
		const owner = await app.handle(jsonRequest('GET', `/products/${PRODUCT_ID}/units`, 'owner', undefined, fixture.orgA));
		expect(owner.status).toBe(200);
		const denied = await app.handle(jsonRequest('GET', `/products/${PRODUCT_ID}/units`, 'member', undefined, fixture.orgA));
		expect(denied.status).toBe(403);
	});

	test('POST /products/:id/units needs product:update', async () => {
		const body = { serialNumber: 'SN-1', storageWarehouseId: WAREHOUSE_ID };
		const denied = await app.handle(jsonRequest('POST', `/products/${PRODUCT_ID}/units`, 'member', body, fixture.orgA));
		expect(denied.status).toBe(403);
		expect(reached).toHaveLength(0);
		const owner = await app.handle(jsonRequest('POST', `/products/${PRODUCT_ID}/units`, 'owner', body, fixture.orgA));
		expect(owner.status).toBe(201);
		expect(reached[0]).toMatchObject({ route: 'add', modelId: PRODUCT_ID, body });
	});

	test('a unit needs its storage warehouse, and status is not writable (400)', async () => {
		const missing = await app.handle(
			jsonRequest('POST', `/products/${PRODUCT_ID}/units`, 'owner', { serialNumber: 'SN-1' }, fixture.orgA),
		);
		expect(missing.status).toBe(400);
		const status = await app.handle(
			jsonRequest('PATCH', `/products/${PRODUCT_ID}/units/${UNIT_ID}`, 'owner', { status: 'sold' }, fixture.orgA),
		);
		expect(status.status).toBe(400);
		expect(reached).toHaveLength(0);
	});

	test('a non-uuid unit id is a 400', async () => {
		const response = await app.handle(jsonRequest('GET', `/products/${PRODUCT_ID}/units/nope`, 'owner', undefined, fixture.orgA));
		expect(response.status).toBe(400);
	});
});

const COMPONENT_UNIT_ID = '01920000-0000-7000-8000-0000000000cc';
const INSTALL_ID = '01920000-0000-7000-8000-0000000000dd';
const INSTALLS = `/products/${PRODUCT_ID}/units/${UNIT_ID}/installed-components`;

describe('installed component routes (BE-10-1)', () => {
	test('the list needs a session (401) and product:read', async () => {
		expect((await app.handle(jsonRequest('GET', INSTALLS))).status).toBe(401);
		expect((await app.handle(jsonRequest('GET', INSTALLS, 'owner', undefined, fixture.orgA))).status).toBe(200);
		expect((await app.handle(jsonRequest('GET', INSTALLS, 'member', undefined, fixture.orgA))).status).toBe(403);
	});

	test('install needs product:update and takes the installer from the session', async () => {
		const body = { componentUnitId: COMPONENT_UNIT_ID };
		expect((await app.handle(jsonRequest('POST', INSTALLS, undefined, body))).status).toBe(401);
		expect((await app.handle(jsonRequest('POST', INSTALLS, 'member', body, fixture.orgA))).status).toBe(403);
		expect(reached).toHaveLength(0);
		const owner = await app.handle(jsonRequest('POST', INSTALLS, 'owner', body, fixture.orgA));
		expect(owner.status).toBe(201);
		expect(reached[0]).toMatchObject({ route: 'install', modelId: PRODUCT_ID, unitId: UNIT_ID, body });
		expect(reached[0].userId).toBeTruthy();
	});

	test('install rejects unknown fields and a non-uuid component unit (400)', async () => {
		for (const body of [{ componentUnitId: 'nope' }, { componentUnitId: COMPONENT_UNIT_ID, status: 'installed' }]) {
			expect((await app.handle(jsonRequest('POST', INSTALLS, 'owner', body, fixture.orgA))).status).toBe(400);
		}
		expect(reached).toHaveLength(0);
	});

	test('remove needs product:update and a warehouse unless the part is damaged', async () => {
		const path = `${INSTALLS}/${INSTALL_ID}/remove`;
		const body = { reason: 'replaced', storageWarehouseId: WAREHOUSE_ID };
		expect((await app.handle(jsonRequest('POST', path, 'member', body, fixture.orgA))).status).toBe(403);
		expect((await app.handle(jsonRequest('POST', path, 'owner', { reason: 'replaced' }, fixture.orgA))).status).toBe(400);
		expect((await app.handle(jsonRequest('POST', path, 'owner', { reason: 'broken' }, fixture.orgA))).status).toBe(400);
		expect(reached).toHaveLength(0);
		expect((await app.handle(jsonRequest('POST', path, 'owner', body, fixture.orgA))).status).toBe(200);
		expect((await app.handle(jsonRequest('POST', path, 'owner', { reason: 'damaged' }, fixture.orgA))).status).toBe(200);
		expect(reached.map((entry) => entry.route)).toEqual(['remove', 'remove']);
	});
});

describe('component and material catalog routes (BE-9-1)', () => {
	test('the lists need a session and product:read', async () => {
		for (const path of ['/inventory/components', '/inventory/materials']) {
			expect((await app.handle(jsonRequest('GET', path))).status).toBe(401);
			expect((await app.handle(jsonRequest('GET', path, 'owner', undefined, fixture.orgA))).status).toBe(200);
			expect((await app.handle(jsonRequest('GET', path, 'member', undefined, fixture.orgA))).status).toBe(403);
		}
	});

	test('create needs product:create and pins the tenant from the session, not the body', async () => {
		const body = { sku: 'CMP-1', name: 'Board', organizationId: fixture.orgB };
		const denied = await app.handle(jsonRequest('POST', '/inventory/components', 'member', body, fixture.orgA));
		expect(denied.status).toBe(403);
		const owner = await app.handle(jsonRequest('POST', '/inventory/components', 'owner', body, fixture.orgA));
		expect(owner.status).toBe(201);
		expect(reached[0]).toMatchObject({ route: 'catalogCreate', body: { organizationId: fixture.orgA } });
	});

	test('a material opening quantity is a positive number (400 otherwise)', async () => {
		const response = await app.handle(
			jsonRequest('POST', '/inventory/materials', 'owner', { sku: 'MAT-1', name: 'Cable', openingQuantity: -1 }, fixture.orgA),
		);
		expect(response.status).toBe(400);
		expect(reached).toHaveLength(0);
	});
});
