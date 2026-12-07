import type { TPaginationResult } from '@ims-erp/common';
import { inject, injectable } from 'tsyringe';
import { paginationResult } from '@utils/pagination.util';
import { STOCK_VALUATION_REPOSITORY_TOKEN } from '../constants/di';
import type {
	IStockValuationRepository,
	TStockValuationQuery,
	TStockValuationRow,
	TStockValuationWarehouse,
} from '../contracts/stock-valuation.contract';

export type TStockValuation = TPaginationResult<TStockValuationRow> & {
	warehouses: TStockValuationWarehouse[];
	/** Materials at moving-average cost, IDR minor units. */
	materialsValue: number;
	/** `in_stock` product units at their own cost, IDR minor units. */
	productUnitsValue: number;
	/** `in_stock` component units at their own cost, IDR minor units. */
	componentUnitsValue: number;
	/** Value of the inventory in the filter, IDR minor units. */
	grandTotal: number;
	/** Book value of the assets and equipment in the filter; not in `grandTotal`. */
	assetsValue: number;
};

/**
 * Inventory value view (ADR-0011 step 5b, BE-8-2): a page of material balances
 * at moving-average cost, and per warehouse the materials plus the `in_stock`
 * product and component units at their own cost. Read-only; no journal is
 * posted.
 */
@injectable()
export class StockValuationService {
	constructor(
		@inject(STOCK_VALUATION_REPOSITORY_TOKEN)
		private readonly valuation: IStockValuationRepository,
	) {}

	async get(query: TStockValuationQuery): Promise<TStockValuation> {
		const [{ rows, total }, warehouses] = await Promise.all([
			this.valuation.rows(query),
			this.valuation.byWarehouse(query.warehouseId),
		]);
		const sum = (pick: (warehouse: TStockValuationWarehouse) => number) => warehouses.reduce((total, warehouse) => total + pick(warehouse), 0);
		return {
			...paginationResult(query, total, rows),
			warehouses,
			materialsValue: sum((warehouse) => warehouse.materialsValue),
			productUnitsValue: sum((warehouse) => warehouse.productUnitsValue),
			componentUnitsValue: sum((warehouse) => warehouse.componentUnitsValue),
			grandTotal: sum((warehouse) => warehouse.totalValue),
			assetsValue: sum((warehouse) => warehouse.assetsValue),
		};
	}
}
