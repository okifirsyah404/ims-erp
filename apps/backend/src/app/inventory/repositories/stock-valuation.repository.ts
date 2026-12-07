import { DRIZZLE_TOKEN } from '@di/provider';
import { items, stocks } from '@drizzle/schemas/inventory.schema';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '@app/product/constants/di';
import type { ExportedProductService } from '@app/product/services/exported-product.service';
import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';
import { and, asc, count, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import { COMPONENT_UNIT_REPOSITORY_TOKEN } from '../constants/di';
import type { IComponentUnitRepository } from '../contracts/catalog.repository.interface';
import type {
	IStockValuationRepository,
	TStockValuationQuery,
	TStockValuationRow,
	TStockValuationWarehouse,
} from '../contracts/stock-valuation.contract';

/**
 * Drizzle implementation of {@link IStockValuationRepository} (BE-8-2,
 * ERP-0297): the rows are material balances from `stocks` at their
 * moving-average cost, filtered, ordered and paged in SQL; the per-warehouse
 * totals add the `in_stock` product and component units at each unit's own
 * cost (specific identification, ERP-0295), and carry the assets and
 * equipment located in the warehouse at book value apart from the inventory
 * total (ERP-0289).
 *
 * @remarks
 * The catalog labels and the warehouse estate are other modules since
 * ADR-0026, so this query joins neither. Labels come from the export facades
 * in one batch per page; the search filter is pushed down as an id set.
 * Product units are read through the product module facade, component units
 * through this module's repository.
 */
@injectable()
export class StockValuationRepository implements IStockValuationRepository {
	constructor(
		@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase,
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly products: Pick<ExportedProductService, 'productsById' | 'findBySearch' | 'unitValueByWarehouse'>,
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses: Pick<ExportedWarehouseService, 'warehousesById' | 'findByWarehouseIds'>,
		@inject(COMPONENT_UNIT_REPOSITORY_TOKEN)
		private readonly componentUnits: Pick<IComponentUnitRepository, 'unitValueByWarehouse'>,
	) {}

	async rows(query: TStockValuationQuery): Promise<{ rows: TStockValuationRow[]; total: number }> {
		const { page, limit, warehouseId, search } = query;

		// Search is resolved through the owning module first; an empty search
		// result short-circuits to an empty page (never to "no filter", which
		// would leak every balance).
		const matchingIds = search ? (await this.products.findBySearch(search)).map((row) => row.id) : undefined;
		if (matchingIds !== undefined && matchingIds.length === 0) return { rows: [], total: 0 };

		const where = and(
			ne(stocks.quantityOnHand, '0'),
			warehouseId ? eq(stocks.warehouseId, warehouseId) : undefined,
			matchingIds ? inArray(stocks.materialId, matchingIds) : undefined,
		);
		const [{ value: total }] = await this.database.select({ value: count() }).from(stocks).where(where);
		if (total === 0) return { rows: [], total: 0 };
		const balances = await this.database
			.select()
			.from(stocks)
			.where(where)
			.orderBy(asc(stocks.warehouseId), asc(stocks.materialId), asc(stocks.binId), asc(stocks.id))
			.limit(limit)
			.offset((page - 1) * limit);

		const [materials, warehouses] = await Promise.all([
			this.products.productsById([...new Set(balances.map((row) => row.materialId))]),
			this.warehouses.warehousesById([...new Set(balances.flatMap((row) => (row.warehouseId ? [row.warehouseId] : [])))]),
		]);
		const rows = balances.map((balance) => {
			const material = materials.get(balance.materialId);
			const warehouse = balance.warehouseId ? warehouses.get(balance.warehouseId) : undefined;
			return {
				materialId: balance.materialId,
				sku: material?.sku ?? '',
				name: material?.name ?? '',
				unit: material?.unitLabel ?? '',
				warehouseId: balance.warehouseId ?? '',
				warehouseCode: warehouse?.code ?? '',
				warehouseName: warehouse?.name ?? '',
				binCode: balance.binId,
				quantityOnHand: balance.quantityOnHand,
				averageCost: balance.averageCost,
				totalValue: balance.totalValue,
			};
		});
		return { rows, total };
	}

	async byWarehouse(warehouseId?: string): Promise<TStockValuationWarehouse[]> {
		const scope = warehouseId ? [warehouseId] : undefined;
		const [materialRows, productUnits, componentUnits, assetRows] = await Promise.all([
			this.database
				.select({
					warehouseId: stocks.warehouseId,
					balances: count(),
					value: sql<string>`coalesce(sum(${stocks.totalValue}), 0)`,
				})
				.from(stocks)
				.where(and(ne(stocks.quantityOnHand, '0'), warehouseId ? eq(stocks.warehouseId, warehouseId) : undefined))
				.groupBy(stocks.warehouseId),
			this.products.unitValueByWarehouse(scope),
			this.componentUnits.unitValueByWarehouse(scope),
			// Assets and equipment of any kind located in the warehouse, at book
			// value. A disposed or lost item has no warehouse, so the warehouse
			// filter already leaves it out.
			this.database
				.select({
					warehouseId: items.warehouseId,
					assets: count(),
					value: sql<string>`coalesce(sum(${items.bookValue}), 0)`,
				})
				.from(items)
				.where(
					and(
						isNotNull(items.warehouseId),
						isNull(items.deletedAt),
						warehouseId ? eq(items.warehouseId, warehouseId) : undefined,
					),
				)
				.groupBy(items.warehouseId),
		]);

		type TEntry = Omit<TStockValuationWarehouse, 'warehouseId' | 'code' | 'name' | 'totalValue'>;
		const grouped = new Map<string, TEntry>();
		const entry = (id: string): TEntry => {
			let found = grouped.get(id);
			if (!found) {
				found = {
					balances: 0,
					productUnits: 0,
					componentUnits: 0,
					materialsValue: 0,
					productUnitsValue: 0,
					componentUnitsValue: 0,
					assets: 0,
					assetsValue: 0,
				};
				grouped.set(id, found);
			}
			return found;
		};
		for (const row of materialRows) {
			if (!row.warehouseId) continue;
			const target = entry(row.warehouseId);
			target.balances = row.balances;
			target.materialsValue = Number(row.value);
		}
		for (const row of productUnits) {
			const target = entry(row.warehouseId);
			target.productUnits = row.units;
			target.productUnitsValue = row.value;
		}
		for (const row of componentUnits) {
			const target = entry(row.warehouseId);
			target.componentUnits = row.units;
			target.componentUnitsValue = row.value;
		}
		for (const row of assetRows) {
			if (!row.warehouseId) continue;
			const target = entry(row.warehouseId);
			target.assets = row.assets;
			target.assetsValue = Number(row.value);
		}

		const warehouses = await this.warehouses.findByWarehouseIds([...grouped.keys()]);
		return [...grouped.entries()]
			.flatMap(([id, values]) => {
				const warehouse = warehouses.get(id);
				if (!warehouse) return [];
				return [
					{
						warehouseId: warehouse.id,
						code: warehouse.code,
						name: warehouse.name,
						...values,
						totalValue: values.materialsValue + values.productUnitsValue + values.componentUnitsValue,
					},
				];
			})
			.sort((a, b) => a.code.localeCompare(b.code));
	}
}
