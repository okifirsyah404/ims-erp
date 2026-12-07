/**
 * Component and material category routes (BE-9-3) through the real Elysia
 * pipeline (`erpGuard` + controller + service), with Better Auth mocked at its
 * seam and the category repositories in memory.
 *
 * Covers: guards (`product:read|create|update|archive`, 401 without session),
 * CRUD with pagination, duplicate name (409), archive while in use (409), and
 * that the two lists are separate (a component category is unknown on the
 * material route).
 */
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { container } from 'tsyringe';
import type { TCatalogCategory } from '../../src/app/inventory/contracts/catalog-category.repository.interface';
import { fixture, installAuthMock, installPermissionResolverMock, resetFixture } from './test-app';

let app: Elysia<any, any, any, any, any, any>;

const request = (method: string, path: string, session?: string, body?: unknown): Request => {
	const headers = new Headers({ 'content-type': 'application/json' });
	if (session) headers.set('x-test-session', session);
	headers.set('x-organization-id', fixture.orgA);
	return new Request(`http://localhost${path}`, {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body),
	});
};

/** In-memory category table plus the live item count per category. */
function memoryRepository(prefix: string) {
	const rows: TCatalogCategory[] = [];
	const usage = new Map<string, number>();
	let next = 0;
	const live = () => rows.filter((row) => row.deletedAt === null);
	return {
		rows,
		usage,
		async paginate(query: { page: number; limit: number; search?: string; isActive?: boolean }) {
			const data = live()
				.filter((row) => !query.search || row.name.toLowerCase().includes(query.search.toLowerCase()))
				.filter((row) => query.isActive === undefined || row.isActive === query.isActive);
			return {
				meta: { page: query.page, limit: query.limit, total: data.length, totalPages: 1 },
				data: data.slice((query.page - 1) * query.limit, query.page * query.limit),
			};
		},
		async findById(id: string) {
			return live().find((row) => row.id === id) ?? null;
		},
		async findByName(name: string) {
			return live().find((row) => row.name.toLowerCase() === name.toLowerCase()) ?? null;
		},
		async create(data: Omit<TCatalogCategory, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>) {
			next += 1;
			const row: TCatalogCategory = {
				id: `${prefix}-0000-7000-8000-${String(next).padStart(12, '0')}`,
				...data,
				createdAt: new Date(0),
				updatedAt: new Date(0),
				deletedAt: null,
			};
			rows.push(row);
			return row;
		},
		async update(id: string, data: Partial<TCatalogCategory>) {
			const row = live().find((candidate) => candidate.id === id);
			if (!row) return null;
			Object.assign(row, data);
			return row;
		},
		async archive(id: string) {
			const row = live().find((candidate) => candidate.id === id);
			if (!row) return null;
			row.deletedAt = new Date();
			return row;
		},
		async countLiveItems(id: string) {
			return usage.get(id) ?? 0;
		},
	};
}

const components = memoryRepository('01930000');
const materials = memoryRepository('01940000');

beforeAll(async () => {
	installAuthMock();
	installPermissionResolverMock();
	const {
		COMPONENT_CATEGORY_REPOSITORY_TOKEN,
		MATERIAL_CATEGORY_REPOSITORY_TOKEN,
		COMPONENT_CATEGORY_SERVICE_TOKEN,
		MATERIAL_CATEGORY_SERVICE_TOKEN,
	} = await import('../../src/app/inventory/constants/di');
	const { ComponentCategoryService, MaterialCategoryService } = await import(
		'../../src/app/inventory/services/catalog-category.service'
	);
	const { ComponentCategoryController } = await import('../../src/app/inventory/controllers/component-category.controller');
	const { MaterialCategoryController } = await import('../../src/app/inventory/controllers/material-category.controller');
	const { erpGuard } = await import('../../src/authorization/elysia-auth');
	container.registerInstance(COMPONENT_CATEGORY_REPOSITORY_TOKEN, components as never);
	container.registerInstance(MATERIAL_CATEGORY_REPOSITORY_TOKEN, materials as never);
	container.registerInstance(COMPONENT_CATEGORY_SERVICE_TOKEN, new ComponentCategoryService(components as never));
	container.registerInstance(MATERIAL_CATEGORY_SERVICE_TOKEN, new MaterialCategoryService(materials as never));
	app = new Elysia()
		.use(erpGuard())
		.use(ComponentCategoryController.plugin())
		.use(MaterialCategoryController.plugin());
});

beforeEach(() => {
	resetFixture();
	for (const repository of [components, materials]) {
		repository.rows.length = 0;
		repository.usage.clear();
	}
});

/** Without the i18n plugin the error message is the translation key. */
type TBody = { data: TCatalogCategory & TCatalogCategory[]; pagination?: { total: number }; errors?: Array<{ message: string }> };
const json = async (response: Response) => (await response.json()) as TBody;

describe.each([
	['component', '/inventory/component-categories', components],
	['material', '/inventory/material-categories', materials],
] as const)('%s categories', (_kind, base, repository) => {
	test('401 without a session', async () => {
		expect((await app.handle(request('GET', base))).status).toBe(401);
	});

	test('a member without product grants cannot create, update or archive (403)', async () => {
		const row = await repository.create({ name: 'Existing', shortName: null, sortOrder: 0, description: null, isActive: true });
		expect((await app.handle(request('POST', base, 'member', { name: 'X' }))).status).toBe(403);
		expect((await app.handle(request('PATCH', `${base}/${row.id}`, 'member', { name: 'Y' }))).status).toBe(403);
		expect((await app.handle(request('DELETE', `${base}/${row.id}`, 'member'))).status).toBe(403);
		expect(repository.rows[0].name).toBe('Existing');
		expect(repository.rows[0].deletedAt).toBeNull();
	});

	test('owner CRUD with a paginated list', async () => {
		const createdResponse = await app.handle(request('POST', base, 'owner', { name: 'Kabel', sortOrder: 2 }));
		expect(createdResponse.status).toBe(201);
		const id = (await json(createdResponse)).data.id;
		await app.handle(request('POST', base, 'owner', { name: 'Konektor', isActive: false }));

		const list = await json(await app.handle(request('GET', `${base}?page=1&limit=10&isActive=true`, 'owner')));
		expect(list.pagination?.total).toBe(1);
		expect(list.data.map((row) => row.name)).toEqual(['Kabel']);

		const updated = await app.handle(request('PATCH', `${base}/${id}`, 'owner', { name: 'Kabel data' }));
		expect(updated.status).toBe(200);
		expect((await json(updated)).data.name).toBe('Kabel data');

		const archived = await app.handle(request('DELETE', `${base}/${id}`, 'owner'));
		expect(archived.status).toBe(200);
		expect((await json(archived)).data.deletedAt).not.toBeNull();
		expect((await app.handle(request('PATCH', `${base}/${id}`, 'owner', { name: 'Z' }))).status).toBe(404);
	});

	test('duplicate name (case-insensitive) is 409 on create and rename', async () => {
		await app.handle(request('POST', base, 'owner', { name: 'Kabel' }));
		const other = await json(await app.handle(request('POST', base, 'owner', { name: 'Lain' })));
		const duplicate = await app.handle(request('POST', base, 'owner', { name: 'kabel' }));
		expect(duplicate.status).toBe(409);
		expect((await json(duplicate)).errors?.[0]?.message).toBe('inventory.categoryNameTaken');
		expect((await app.handle(request('PATCH', `${base}/${other.data.id}`, 'owner', { name: 'KABEL' }))).status).toBe(409);
	});

	test('archive is refused while live items use the category', async () => {
		const row = await repository.create({ name: 'Dipakai', shortName: null, sortOrder: 0, description: null, isActive: true });
		repository.usage.set(row.id, 3);
		const response = await app.handle(request('DELETE', `${base}/${row.id}`, 'owner'));
		expect(response.status).toBe(409);
		expect((await json(response)).errors?.[0]?.message).toBe('inventory.categoryInUse');
		expect(repository.rows[0].deletedAt).toBeNull();
	});
});

test('the lists are separate: a component category is unknown on the material route', async () => {
	const component = await components.create({ name: 'Board', shortName: null, sortOrder: 0, description: null, isActive: true });
	const response = await app.handle(request('PATCH', `/inventory/material-categories/${component.id}`, 'owner', { name: 'X' }));
	expect(response.status).toBe(404);
	expect((await json(response)).errors?.[0]?.message).toBe('inventory.categoryNotFound');
});
