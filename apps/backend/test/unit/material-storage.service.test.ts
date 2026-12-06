/**
 * BE-9-2 material storage warehouse on the material catalog writes:
 * create (with and without opening quantity), update with and without stock
 * in another warehouse, archived warehouse rejected, and the BE-9-3 category
 * check (a category of another catalog is unknown here).
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { TMaterialSelect } from '@drizzle/schemas/inventory.schema';
import { InventoryReferenceError } from '../../src/app/inventory/errors/inventory.errors';
import {
	CatalogCategoryNotFoundError,
	MaterialStockElsewhereError,
	StorageWarehouseMismatchError,
} from '../../src/app/inventory/errors/catalog.errors';
import { MaterialService } from '../../src/app/inventory/services/material.service';
import { AuditWriterDouble } from '../helpers/audit-writer-double';

const W_MAIN = '01920000-0000-7000-8000-0000000000w1';
const W_OTHER = '01920000-0000-7000-8000-0000000000w2';
const W_ARCHIVED = '01920000-0000-7000-8000-0000000000w3';
const MATERIAL_CATEGORY = '01920000-0000-7000-8000-0000000000c1';
const COMPONENT_CATEGORY = '01920000-0000-7000-8000-0000000000c2';
const NAMES = new Map([
	[W_MAIN, 'Gudang Utama'],
	[W_OTHER, 'Gudang Kedua'],
]);

let rows: TMaterialSelect[];
let holdings: Map<string, string[]>;
let posted: Array<{ warehouseId: string; productId: string }>;
let service: MaterialService;

function material(over: Partial<TMaterialSelect> = {}): TMaterialSelect {
	return {
		id: 'mat-1',
		organizationId: null,
		code: 'MAT-00001',
		sku: 'KBL',
		name: 'Kabel',
		storageWarehouseId: null,
		categoryId: null,
		deletedAt: null,
		purchasePrice: 800_000,
		sellingPrice: 1_200_000,
		...over,
	} as TMaterialSelect;
}

beforeEach(() => {
	rows = [];
	holdings = new Map();
	posted = [];
	const repository = {
		findById: async (id: string) => rows.find((row) => row.id === id && row.deletedAt === null) ?? null,
		findBySku: async () => null,
		categoryUsable: async (id: string) => id === MATERIAL_CATEGORY,
		warehousesHolding: async (id: string) => holdings.get(id) ?? [],
		create: async (data: Partial<TMaterialSelect>, code: string) => {
			const row = material({ ...data, id: `mat-${rows.length + 1}`, code });
			rows.push(row);
			return row;
		},
		update: async (id: string, data: Partial<TMaterialSelect>) => {
			const row = rows.find((candidate) => candidate.id === id);
			if (!row) return null;
			Object.assign(row, data);
			return row;
		},
	};
	service = new MaterialService(
		repository as never,
		{ next: async () => 'MAT-00009' },
		{
			assertWarehouseLive: async (id: string) => {
				if (!NAMES.has(id)) throw new InventoryReferenceError('warehouse', 'warehouse.notFound');
			},
			postMovement: async (input: { warehouseId: string; productId: string }) => {
				posted.push({ warehouseId: input.warehouseId, productId: input.productId });
				return {} as never;
			},
		} as never,
		new AuditWriterDouble(),
		undefined,
		{ getNameMap: async (ids: string[]) => new Map(ids.flatMap((id) => (NAMES.has(id) ? [[id, NAMES.get(id)!]] : []))) },
	);
});

const base = { sku: 'KBL', name: 'Kabel', unitLabel: 'm', sellingPrice: 0, purchasePrice: 0 } as never as Record<string, unknown>;

describe('material create (BE-9-2)', () => {
	test('stores the storage warehouse; null by default', async () => {
		const limited = await service.create({ ...base, storageWarehouseId: W_MAIN } as never, 'org');
		const free = await service.create({ ...base, sku: 'KBL-2' } as never, 'org');
		expect(limited.storageWarehouseId).toBe(W_MAIN);
		expect(free.storageWarehouseId).toBeNull();
	});

	test('an archived or unknown storage warehouse is refused', async () => {
		await expect(service.create({ ...base, storageWarehouseId: W_ARCHIVED } as never, 'org')).rejects.toBeInstanceOf(
			InventoryReferenceError,
		);
		expect(rows).toHaveLength(0);
	});

	test('the opening quantity must go into the storage warehouse', async () => {
		const error = await service
			.create({ ...base, storageWarehouseId: W_MAIN, openingQuantity: 5, openingWarehouseId: W_OTHER } as never, 'org')
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(StorageWarehouseMismatchError);
		expect((error as StorageWarehouseMismatchError).params).toEqual({ warehouse: 'Gudang Utama' });
		expect(rows).toHaveLength(0);

		await service.create({ ...base, storageWarehouseId: W_MAIN, openingQuantity: 5, openingWarehouseId: W_MAIN } as never, 'org');
		expect(posted).toEqual([{ warehouseId: W_MAIN, productId: 'mat-1' }]);
	});

	test('BE-9-3: only a material category is accepted', async () => {
		await expect(service.create({ ...base, categoryId: COMPONENT_CATEGORY } as never, 'org')).rejects.toBeInstanceOf(
			CatalogCategoryNotFoundError,
		);
		await expect(service.create({ ...base, categoryId: MATERIAL_CATEGORY } as never, 'org')).resolves.toBeDefined();
	});
});

describe('material update (BE-9-2)', () => {
	test('setting a storage warehouse with no stock elsewhere is accepted', async () => {
		rows.push(material());
		holdings.set('mat-1', [W_MAIN]);
		const updated = await service.update('mat-1', { storageWarehouseId: W_MAIN });
		expect(updated.storageWarehouseId).toBe(W_MAIN);
	});

	test('changing it while another warehouse holds stock is refused and names that warehouse', async () => {
		rows.push(material({ storageWarehouseId: W_MAIN }));
		holdings.set('mat-1', [W_MAIN, W_OTHER]);
		const error = await service.update('mat-1', { storageWarehouseId: W_OTHER }).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(MaterialStockElsewhereError);
		expect((error as MaterialStockElsewhereError).params).toEqual({ warehouse: 'Gudang Utama' });
		expect(rows[0].storageWarehouseId).toBe(W_MAIN);
	});

	test('lifting the limit (null) is always accepted; an archived warehouse is refused', async () => {
		rows.push(material({ storageWarehouseId: W_MAIN }));
		holdings.set('mat-1', [W_MAIN, W_OTHER]);
		await expect(service.update('mat-1', { storageWarehouseId: W_ARCHIVED })).rejects.toBeInstanceOf(InventoryReferenceError);
		expect((await service.update('mat-1', { storageWarehouseId: null })).storageWarehouseId).toBeNull();
	});
});
