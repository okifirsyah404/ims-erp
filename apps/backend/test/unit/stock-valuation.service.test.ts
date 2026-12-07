/**
 * Inventory value view (ADR-0011 step 5b, BE-8-2): material balances at cost,
 * value per warehouse split by catalog, and the totals over the same
 * warehouse filter.
 */
import { describe, expect, test } from 'bun:test';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import type { TStockValuationQuery } from '../../src/app/inventory/contracts/stock-valuation.contract';
import { StockValuationRepository } from '../../src/app/inventory/repositories/stock-valuation.repository';
import { StockValuationService } from '../../src/app/inventory/services/stock-valuation.service';

const warehouse = (warehouseId: string, code: string, values: { materials: number; products: number; components: number; assets?: number }) => ({
	warehouseId,
	code,
	name: code,
	balances: 1,
	productUnits: 1,
	componentUnits: 1,
	materialsValue: values.materials,
	productUnitsValue: values.products,
	componentUnitsValue: values.components,
	totalValue: values.materials + values.products + values.components,
	assets: values.assets ? 1 : 0,
	assetsValue: values.assets ?? 0,
});

describe('stock valuation service', () => {
	test('pages the material balances and sums the split per warehouse', async () => {
		const seen: (string | undefined)[] = [];
		const service = new StockValuationService({
			async rows(query: TStockValuationQuery) {
				seen.push(query.warehouseId);
				return {
					rows: [
						{
							materialId: 'm1',
							sku: 'CBL',
							name: 'Kabel',
							unit: 'm',
							warehouseId: 'w1',
							warehouseCode: 'WH1',
							warehouseName: 'Gudang',
							binCode: null,
							quantityOnHand: '10.000',
							averageCost: 7_000,
							totalValue: 70_000,
						},
					],
					total: 51,
				};
			},
			async byWarehouse(warehouseId?: string) {
				seen.push(warehouseId);
				return [
					warehouse('w1', 'WH1', { materials: 70_000, products: 1_000_000, components: 250_000, assets: 900_000 }),
					warehouse('w2', 'WH2', { materials: 30_001, products: 0, components: 5 }),
				];
			},
		});
		const result = await service.get({ page: 2, limit: 50, warehouseId: 'w1' });
		expect(result.meta).toEqual({ page: 2, limit: 50, total: 51, totalPages: 2 });
		expect(result.materialsValue).toBe(100_001);
		expect(result.productUnitsValue).toBe(1_000_000);
		expect(result.componentUnitsValue).toBe(250_005);
		// Assets and equipment are fixed assets: summed apart, never in the inventory total.
		expect(result.grandTotal).toBe(1_350_006);
		expect(result.assetsValue).toBe(900_000);
		expect(result.warehouses).toHaveLength(2);
		expect(seen).toEqual(['w1', 'w1']);
	});
});

/**
 * A Drizzle stand-in: the n-th `select().from().where().groupBy()` chain
 * resolves to the n-th row set (material balances first, then assets).
 */
function groupedDatabase(...sets: unknown[][]): BunSQLDatabase {
	let call = 0;
	return {
		select: () => {
			const rows = sets[call++] ?? [];
			const chain = { from: () => chain, where: () => chain, groupBy: async () => rows };
			return chain;
		},
	} as unknown as BunSQLDatabase;
}

describe('stock valuation repository: per-warehouse split', () => {
	test('merges material balances with in_stock units at their own cost and assets at book value', async () => {
		const unitScopes: Array<string[] | undefined> = [];
		const repository = new StockValuationRepository(
			groupedDatabase([
				{ warehouseId: 'w1', balances: 3, value: '70000' },
				// A balance without a warehouse is not a warehouse total.
				{ warehouseId: null, balances: 1, value: '5' },
			], [
				// Book value of the assets located in w1; kept out of totalValue.
				{ warehouseId: 'w1', assets: 2, value: '900000' },
			]),
			{
				productsById: async () => new Map(),
				findBySearch: async () => [],
				unitValueByWarehouse: async (ids?: string[]) => {
					unitScopes.push(ids);
					return [
						{ warehouseId: 'w1', units: 2, value: 1_000_000 },
						{ warehouseId: 'w2', units: 1, value: 400_000 },
					];
				},
			},
			{
				warehousesById: async () => new Map(),
				findByWarehouseIds: async (ids: string[]) =>
					new Map(ids.map((id) => [id, { id, code: id.toUpperCase(), name: `Gudang ${id}` }])) as never,
			},
			{
				unitValueByWarehouse: async (ids?: string[]) => {
					unitScopes.push(ids);
					return [{ warehouseId: 'w2', units: 4, value: 80_000 }];
				},
			},
		);

		const rows = await repository.byWarehouse();
		expect(unitScopes).toEqual([undefined, undefined]);
		expect(rows).toEqual([
			{
				warehouseId: 'w1',
				code: 'W1',
				name: 'Gudang w1',
				balances: 3,
				productUnits: 2,
				componentUnits: 0,
				materialsValue: 70_000,
				productUnitsValue: 1_000_000,
				componentUnitsValue: 0,
				totalValue: 1_070_000,
				assets: 2,
				assetsValue: 900_000,
			},
			{
				warehouseId: 'w2',
				code: 'W2',
				name: 'Gudang w2',
				balances: 0,
				productUnits: 1,
				componentUnits: 4,
				materialsValue: 0,
				productUnitsValue: 400_000,
				componentUnitsValue: 80_000,
				totalValue: 480_000,
				assets: 0,
				assetsValue: 0,
			},
		]);
	});

	test('a warehouse filter narrows the unit sums to that warehouse', async () => {
		const unitScopes: Array<string[] | undefined> = [];
		const unitValue = async (ids?: string[]) => {
			unitScopes.push(ids);
			return [];
		};
		const repository = new StockValuationRepository(
			groupedDatabase([]),
			{ productsById: async () => new Map(), findBySearch: async () => [], unitValueByWarehouse: unitValue },
			{ warehousesById: async () => new Map(), findByWarehouseIds: async () => new Map() },
			{ unitValueByWarehouse: unitValue },
		);
		expect(await repository.byWarehouse('w9')).toEqual([]);
		expect(unitScopes).toEqual([['w9'], ['w9']]);
	});
});
