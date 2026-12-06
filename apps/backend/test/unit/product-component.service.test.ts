import { describe, expect, test } from 'bun:test';
import type { TProductComponentSelect } from '@drizzle/schemas/product.schema';
import type { TInventoryCatalogItem } from '../../src/app/product/contracts/product-counts.port';
import type {
	IProductComponentRepository,
	TProductComponentLine,
} from '../../src/app/product/contracts/product-component.repository.interface';
import { compositionListQuerySchema } from '../../src/app/product/contracts/product.contract';
import {
	ProductComponentInvalidError,
	ProductCompositionDuplicateError,
	ProductCompositionLineNotFoundError,
	ProductNotFoundError,
} from '../../src/app/product/errors/product.errors';
import { ProductComponentService } from '../../src/app/product/services/product-component.service';

const PRODUCT = 'p1';
const ORG = 'org-1';

/** A live catalog item of the inventory port (ADR-0036 component/material catalogs). */
const item = (
	id: string,
	itemType: 'component' | 'material',
	organizationId: string | null = ORG,
	extra: Partial<TInventoryCatalogItem> = {},
): TInventoryCatalogItem => ({
	id,
	itemType,
	organizationId,
	code: itemType === 'component' ? `CMP-${id}` : `MAT-${id}`,
	sku: id.toUpperCase(),
	name: `Item ${id}`,
	unitLabel: 'pcs',
	sellingPrice: 0,
	purchasePrice: 0,
	specification: null,
	imageObjectKey: null,
	isActive: true,
	warrantyMonths: null,
	categoryId: null,
	categoryName: null,
	brand: null,
	onHand: '0',
	archived: false,
	...extra,
});

/** In-memory composition table over a fixed catalog; `parent` null = unknown product. */
function setup(parent: { organizationId: string | null } | null, catalog: TInventoryCatalogItem[]) {
	let rows: TProductComponentSelect[] = [];
	const row = (line: TProductComponentLine, sortOrder: number): TProductComponentSelect =>
		({
			id: `row-${line.itemId}`,
			productModelId: PRODUCT,
			itemType: line.itemType,
			itemId: line.itemId,
			quantity: line.quantity.toFixed(3),
			sortOrder,
			createdAt: new Date(0),
			updatedAt: null,
			deletedAt: null,
		}) as TProductComponentSelect;
	const repo: IProductComponentRepository = {
		list: async () => rows,
		findRow: async (_model, rowId) => rows.find((candidate) => candidate.id === rowId) ?? null,
		add: async (_model, line) => {
			const created = row(line, rows.length);
			rows.push(created);
			return created;
		},
		updateQuantity: async (rowId, quantity) => {
			const found = rows.find((candidate) => candidate.id === rowId);
			if (found) found.quantity = quantity.toFixed(3);
		},
		remove: async (rowId) => {
			rows = rows.filter((candidate) => candidate.id !== rowId);
		},
		replace: async (_model, lines) => {
			rows = lines.map(row);
		},
	};
	const service = new ProductComponentService(
		{ findById: async () => (parent ? ({ id: PRODUCT, ...parent } as never) : null) },
		repo,
		{ catalogItemsByIds: async (ids) => catalog.filter((candidate) => ids.includes(candidate.id)) },
	);
	return { service, rows: () => rows };
}

describe('ProductComponentService (BE-9-1)', () => {
	test('saves components and materials in list order with their catalog labels', async () => {
		const { service, rows } = setup({ organizationId: ORG }, [item('c1', 'component'), item('m1', 'material', null)]);
		const saved = await service.replace(PRODUCT, [
			{ itemType: 'material', itemId: 'm1', quantity: 3 },
			{ itemType: 'component', itemId: 'c1', quantity: 1 },
		]);
		expect(rows().map((line) => line.itemId)).toEqual(['m1', 'c1']);
		expect(saved.map((line) => [line.itemType, line.code, line.sortOrder])).toEqual([
			['material', 'MAT-m1', 0],
			['component', 'CMP-c1', 1],
		]);
	});

	test('an empty list clears the composition', async () => {
		const { service, rows } = setup({ organizationId: ORG }, []);
		await service.replace(PRODUCT, []);
		expect(rows()).toEqual([]);
	});

	test('unknown product is a 404 on read and write', async () => {
		const { service } = setup(null, []);
		await expect(service.list(PRODUCT)).rejects.toBeInstanceOf(ProductNotFoundError);
		await expect(service.replace(PRODUCT, [])).rejects.toBeInstanceOf(ProductNotFoundError);
		await expect(service.add(PRODUCT, { itemType: 'component', itemId: 'c1', quantity: 1 })).rejects.toBeInstanceOf(
			ProductNotFoundError,
		);
	});

	test('rejects missing, archived, wrong-catalog and foreign-tenant lines', async () => {
		const { service } = setup({ organizationId: ORG }, [
			item('old', 'component', ORG, { archived: true }),
			item('mat', 'material'),
			item('other', 'component', 'org-2'),
		]);
		for (const itemId of ['gone', 'old', 'mat', 'other']) {
			await expect(service.replace(PRODUCT, [{ itemType: 'component', itemId, quantity: 1 }])).rejects.toBeInstanceOf(
				ProductComponentInvalidError,
			);
		}
	});

	test('a global product may only use global items', async () => {
		const { service } = setup({ organizationId: null }, [item('tenant', 'component', ORG), item('global', 'component', null)]);
		await expect(
			service.replace(PRODUCT, [{ itemType: 'component', itemId: 'tenant', quantity: 1 }]),
		).rejects.toBeInstanceOf(ProductComponentInvalidError);
		await service.replace(PRODUCT, [{ itemType: 'component', itemId: 'global', quantity: 1 }]);
	});

	test('add appends one line and refuses the same item twice', async () => {
		const { service, rows } = setup({ organizationId: ORG }, [item('c1', 'component')]);
		const added = await service.add(PRODUCT, { itemType: 'component', itemId: 'c1', quantity: 2 });
		expect(added).toMatchObject({ itemId: 'c1', quantity: '2.000', sortOrder: 0 });
		await expect(service.add(PRODUCT, { itemType: 'component', itemId: 'c1', quantity: 1 })).rejects.toBeInstanceOf(
			ProductCompositionDuplicateError,
		);
		expect(rows()).toHaveLength(1);
	});

	test('updates the quantity and removes a line; an unknown line is a 404', async () => {
		const { service, rows } = setup({ organizationId: ORG }, [item('c1', 'component')]);
		const added = await service.add(PRODUCT, { itemType: 'component', itemId: 'c1', quantity: 2 });
		expect((await service.updateQuantity(PRODUCT, added.id, 5)).quantity).toBe('5.000');
		await expect(service.updateQuantity(PRODUCT, 'row-none', 1)).rejects.toBeInstanceOf(ProductCompositionLineNotFoundError);
		await service.remove(PRODUCT, added.id);
		expect(rows()).toEqual([]);
		await expect(service.remove(PRODUCT, added.id)).rejects.toBeInstanceOf(ProductCompositionLineNotFoundError);
	});

	test('the page filters by item type and sorts by name', async () => {
		const { service } = setup({ organizationId: ORG }, [
			item('b', 'component', ORG, { name: 'Bravo' }),
			item('a', 'component', ORG, { name: 'Alpha' }),
			item('m', 'material', ORG, { name: 'Mike' }),
		]);
		await service.replace(PRODUCT, [
			{ itemType: 'component', itemId: 'b', quantity: 1 },
			{ itemType: 'material', itemId: 'm', quantity: 1 },
			{ itemType: 'component', itemId: 'a', quantity: 1 },
		]);
		const page = await service.paginate(PRODUCT, compositionListQuerySchema.parse({ itemType: 'component', sortBy: 'name' }));
		expect(page.meta.total).toBe(2);
		expect(page.data.map((line) => line.name)).toEqual(['Alpha', 'Bravo']);
	});
});
