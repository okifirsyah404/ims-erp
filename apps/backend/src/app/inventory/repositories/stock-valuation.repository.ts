import { DRIZZLE_TOKEN } from '@di/provider';
import { stocks } from '@drizzle/schemas/inventory.schema';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '@app/product/constants/di';
import type { ExportedProductService } from '@app/product/services/exported-product.service';
import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';
import type { TUnitBalance } from '@shared/units/unit-move';
import { and, eq, inArray, ne } from 'drizzle-orm';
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

/** One valuation balance before labels: a material `stocks` row or a unit count (ERP-0295). */
type TValuationBalance = {
	itemId: string;
	warehouseId: string | null;
	binId: string | null;
	quantityOnHand: string;
	averageCost: number;
	totalValue: number;
};

/**
 * Drizzle implementation of {@link IStockValuationRepository}: materials read
 * `stocks` (moving-average cost, ADR-0011 step 4b); products and components
 * are counted from their units on hand and valued at each unit's own cost
 * (ERP-0295, specific identification). Every row is decorated with the item
 * and warehouse labels.
 *
 * @remarks
 * The product master and the warehouse estate are other modules since
 * ADR-0026, so this query joins neither. Labels come from the export facades
 * in one batch per page; the search filter is pushed down as an id set. Unit
 * counts live in two other tables (one in the product module), so the three
 * sources are merged and paged in memory.
 */
@injectable()
export class StockValuationRepository implements IStockValuationRepository {
	constructor(
		@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase,
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly products: Pick<
			ExportedProductService,
			'productsById' | 'findBySearch' | 'productUnitBalances'
		>,
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses: Pick<
			ExportedWarehouseService,
			'warehousesById' | 'findByWarehouseIds'
		>,
		@inject(COMPONENT_UNIT_REPOSITORY_TOKEN)
		private readonly componentUnits: Pick<IComponentUnitRepository, 'unitBalances'>,
	) {}

	/** Every non-zero balance of the filter: materials from `stocks`, products and components from their units. */
	private async balances(warehouseId?: string, itemIds?: string[]): Promise<TValuationBalance[]> {
		const materialRows = await this.database
			.select()
			.from(stocks)
			.where(
				and(
					ne(stocks.quantityOnHand, '0'),
					warehouseId ? eq(stocks.warehouseId, warehouseId) : undefined,
					itemIds ? inArray(stocks.materialId, itemIds) : undefined,
				),
			);
		const filter = { warehouseId, modelIds: itemIds };
		const [productUnits, componentUnits] = await Promise.all([
			this.products.productUnitBalances(filter),
			this.componentUnits.unitBalances(filter),
		]);
		const unit = (row: TUnitBalance): TValuationBalance => ({
			itemId: row.modelId,
			warehouseId: row.warehouseId,
			binId: row.binId,
			quantityOnHand: row.onHand.toFixed(3),
			averageCost: row.onHand === 0 ? 0 : Math.round(row.totalValue / row.onHand),
			totalValue: row.totalValue,
		});
		return [
			...materialRows.map((row) => ({
				itemId: row.materialId,
				warehouseId: row.warehouseId,
				binId: row.binId,
				quantityOnHand: row.quantityOnHand,
				averageCost: row.averageCost,
				totalValue: row.totalValue,
			})),
			...[...productUnits, ...componentUnits].filter((row) => row.onHand > 0).map(unit),
		];
	}

	async rows(query: TStockValuationQuery): Promise<{ rows: TStockValuationRow[]; total: number }> {
		const { page, limit, warehouseId, search } = query;

		// Search is resolved through the owning module first; an empty search
		// result short-circuits to an empty page (never to "no filter", which
		// would leak every item).
		const matchingProductIds = search
			? (await this.products.findBySearch(search)).map((row) => row.id)
			: undefined;
		if (matchingProductIds !== undefined && matchingProductIds.length === 0) {
			return { rows: [], total: 0 };
		}

		const balances = await this.balances(warehouseId, matchingProductIds);
		const [products, warehouses] = await Promise.all([
			this.products.productsById([...new Set(balances.map((row) => row.itemId))]),
			this.warehouses.warehousesById([
				...new Set(balances.flatMap((row) => (row.warehouseId ? [row.warehouseId] : []))),
			]),
		]);

		const rows = balances.map((balance) => {
			const product = products.get(balance.itemId);
			const warehouse = balance.warehouseId ? warehouses.get(balance.warehouseId) : undefined;
			return {
				productId: balance.itemId,
				sku: product?.sku ?? '',
				name: product?.name ?? '',
				unit: product?.unitLabel ?? '',
				warehouseId: balance.warehouseId ?? '',
				warehouseCode: warehouse?.code ?? '',
				warehouseName: warehouse?.name ?? '',
				binCode: balance.binId,
				quantityOnHand: balance.quantityOnHand,
				averageCost: balance.averageCost,
				totalValue: balance.totalValue,
			};
		});

		// Stable order: warehouse code, then SKU, then bin.
		rows.sort(
			(a, b) =>
				a.warehouseCode.localeCompare(b.warehouseCode) ||
				a.sku.localeCompare(b.sku) ||
				(a.binCode ?? '').localeCompare(b.binCode ?? ''),
		);

		return { rows: rows.slice((page - 1) * limit, page * limit), total: rows.length };
	}

	async byWarehouse(warehouseId?: string): Promise<TStockValuationWarehouse[]> {
		const grouped = new Map<string, { balances: number; totalValue: number }>();
		for (const row of await this.balances(warehouseId)) {
			if (!row.warehouseId) continue;
			const entry = grouped.get(row.warehouseId) ?? { balances: 0, totalValue: 0 };
			entry.balances += 1;
			entry.totalValue += row.totalValue;
			grouped.set(row.warehouseId, entry);
		}

		const warehouses = await this.warehouses.findByWarehouseIds([...grouped.keys()]);
		return [...grouped.entries()]
			.flatMap(([id, entry]) => {
				const warehouse = warehouses.get(id);
				if (!warehouse) return [];
				return [
					{
						warehouseId: warehouse.id,
						code: warehouse.code,
						name: warehouse.name,
						balances: entry.balances,
						totalValue: entry.totalValue,
					},
				];
			})
			.sort((a, b) => a.code.localeCompare(b.code));
	}
}
