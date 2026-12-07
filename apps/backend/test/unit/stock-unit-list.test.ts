/**
 * BE-8-2 (ERP-0322): the cross-model unit lists (`GET /products/units`,
 * `GET /inventory/component-units`) and the warehouse read scope that narrows
 * them and the material balance list.
 */
import { describe, expect, test } from 'bun:test';
import type { IProductUnitRepository } from '../../src/app/product/contracts/product-unit.repository.interface';
import { ProductRuleViolationError } from '../../src/app/product/errors/product.errors';
import { ProductUnitService } from '../../src/app/product/services/product-unit.service';
import type { IComponentUnitRepository } from '../../src/app/inventory/contracts/catalog.repository.interface';
import { InventoryRuleViolationError } from '../../src/app/inventory/errors/inventory.errors';
import { ComponentUnitService } from '../../src/app/inventory/services/component-unit.service';
import { narrowWarehouses, readableWarehouseIds } from '../../src/authorization/warehouse-read-scope';
import type { TStockUnitFilter, TStockUnitRecord } from '../../src/shared/units/stock-unit.contract';
import { presentStockUnits } from '../../src/shared/units/stock-unit.presenter';

const record = (overrides: Partial<TStockUnitRecord> = {}): TStockUnitRecord => ({
	id: 'u1',
	serialNumber: 'SN-1',
	status: 'in_stock',
	itemId: 'm1',
	itemName: 'Reader',
	itemSku: 'RDR',
	imageObjectKey: null,
	storageWarehouseId: 'w1',
	binId: 'b1',
	acquiredOn: '2026-11-01',
	supplierWarrantyExpiresOn: null,
	unitCost: 1_500_000,
	...overrides,
});

const names = {
	getNameMap: async (ids: string[]) => new Map(ids.map((id) => [id, `Gudang ${id}`])),
	getStorageNameMap: async (ids: string[]) => new Map(ids.map((id) => [id, `Rak ${id}`])),
};

const filter = (overrides: Partial<TStockUnitFilter> = {}): TStockUnitFilter => ({
	page: 1,
	limit: 20,
	status: 'in_stock',
	sortBy: 'serialNumber',
	sortDir: 'asc',
	...overrides,
});

describe('warehouse read scope', () => {
	const session = (role: string | null, id = 'user-1') => ({ session: { user: { id, role } } }) as never;
	const pic = (ids: string[]) => ({ listWarehouseIdsForUser: async () => ids });

	test('an application admin sees every warehouse, even when in charge of one', async () => {
		expect(await readableWarehouseIds(session('admin'), pic(['w1']))).toBeUndefined();
	});

	test('a person in charge sees only the warehouses they manage', async () => {
		expect(await readableWarehouseIds(session('user'), pic(['w1', 'w2']))).toEqual(['w1', 'w2']);
	});

	test('a stock reader in charge of no warehouse keeps the role-wide view', async () => {
		expect(await readableWarehouseIds(session('user'), pic([]))).toBeUndefined();
	});

	test('a requested warehouse inside the scope is kept, outside it gives nothing', () => {
		expect(narrowWarehouses(['w1', 'w2'], 'w2')).toEqual(['w2']);
		expect(narrowWarehouses(['w1'], 'w9')).toEqual([]);
		expect(narrowWarehouses(undefined, 'w9')).toEqual(['w9']);
		expect(narrowWarehouses(['w1'], undefined)).toEqual(['w1']);
		expect(narrowWarehouses(undefined, undefined)).toBeUndefined();
	});
});

describe('unit list presenter', () => {
	test('adds warehouse and bin names and keeps the cost for read_cost holders', async () => {
		const [row] = await presentStockUnits([record()], true, names);
		expect(row).toEqual({
			id: 'u1',
			serialNumber: 'SN-1',
			status: 'in_stock',
			itemId: 'm1',
			itemName: 'Reader',
			itemSku: 'RDR',
			storageWarehouseId: 'w1',
			binId: 'b1',
			acquiredOn: '2026-11-01',
			supplierWarrantyExpiresOn: null,
			unitCost: 1_500_000,
			imageUrl: null,
			storageWarehouseName: 'Gudang w1',
			binName: 'Rak b1',
		});
	});

	test('nulls the cost without product:read_cost and reads no names for an empty page', async () => {
		const [row] = await presentStockUnits([record({ binId: null, storageWarehouseId: null })], false, names);
		expect(row?.unitCost).toBeNull();
		expect(row?.storageWarehouseName).toBeNull();
		expect(row?.binName).toBeNull();
		let calls = 0;
		const counting = {
			getNameMap: async () => {
				calls += 1;
				return new Map<string, string>();
			},
			getStorageNameMap: async () => {
				calls += 1;
				return new Map<string, string>();
			},
		};
		expect(await presentStockUnits([], true, counting)).toEqual([]);
		expect(calls).toBe(0);
	});
});

describe('product unit list across models', () => {
	test('passes the scoped filter to the repository and presents the page', async () => {
		const seen: TStockUnitFilter[] = [];
		const units = {
			paginateStock: async (query: TStockUnitFilter) => {
				seen.push(query);
				return { data: [record()], meta: { page: 1, limit: 20, total: 1, totalPages: 1 } };
			},
		} as unknown as IProductUnitRepository;
		const service = new ProductUnitService({} as never, units, names as never, {} as never);
		const page = await service.listStock(filter({ warehouseIds: ['w1'], modelId: 'm1' }), false);
		expect(seen).toEqual([filter({ warehouseIds: ['w1'], modelId: 'm1' })]);
		expect(page.meta.total).toBe(1);
		expect(page.data[0]?.unitCost).toBeNull();
		expect(page.data[0]?.storageWarehouseName).toBe('Gudang w1');
	});

	test('rejects a status that is not a product unit status', async () => {
		const service = new ProductUnitService({} as never, {} as IProductUnitRepository, names as never, {} as never);
		await expect(service.listStock(filter({ status: 'installed' }), true)).rejects.toBeInstanceOf(ProductRuleViolationError);
	});
});

describe('component unit list across models', () => {
	test('accepts installed (a component-only status) and rejects an unknown one', async () => {
		const units = {
			paginateStock: async () => ({ data: [record({ status: 'installed', storageWarehouseId: null, binId: null })], meta: { page: 1, limit: 20, total: 1, totalPages: 1 } }),
		} as unknown as IComponentUnitRepository;
		const service = new ComponentUnitService({} as never, units, names as never, {} as never);
		const page = await service.listStock(filter({ status: 'installed' }), true);
		expect(page.data[0]?.status).toBe('installed');
		expect(page.data[0]?.unitCost).toBe(1_500_000);
		await expect(service.listStock(filter({ status: 'scrapped' }), true)).rejects.toBeInstanceOf(InventoryRuleViolationError);
	});
});
