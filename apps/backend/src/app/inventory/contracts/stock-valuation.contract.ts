import { z } from 'zod';

/**
 * Inventory value view (`/stock/valuation`, ADR-0011 step 5b): balances at
 * their moving-average cost. Money is IDR minor units.
 */
export const stockValuationQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('1-based page'),
	limit: z.coerce.number().int().min(1).max(200).default(50).describe('Rows per page (max 200)'),
	warehouseId: z.uuid().optional().describe('Only this warehouse (also narrows the warehouse totals)'),
	search: z.string().trim().max(100).optional().describe('Text search over the material balances by SKU or name (the warehouse totals ignore it)'),
});

export type TStockValuationQuery = z.output<typeof stockValuationQuerySchema>;

/** One material balance at cost (BE-8-2: units are valued in the warehouse totals only). */
export type TStockValuationRow = {
	materialId: string;
	sku: string;
	name: string;
	unit: string;
	warehouseId: string;
	warehouseCode: string;
	warehouseName: string;
	binCode: string | null;
	quantityOnHand: string;
	averageCost: number;
	totalValue: number;
};

/** Value held per warehouse, split by catalog (BE-8-2). */
export type TStockValuationWarehouse = {
	warehouseId: string;
	code: string;
	name: string;
	/** Non-zero material balances. */
	balances: number;
	/** `in_stock` product units. */
	productUnits: number;
	/** `in_stock` component units. */
	componentUnits: number;
	materialsValue: number;
	productUnitsValue: number;
	componentUnitsValue: number;
	/** Materials plus product and component units: the inventory held here. */
	totalValue: number;
	/** Live assets and equipment (`inventory.items`, any kind) located here. */
	assets: number;
	/** Their book value. Fixed assets, not inventory: kept out of `totalValue`. */
	assetsValue: number;
};

/** Persistence port for the inventory value view (read-only). */
export interface IStockValuationRepository {
	/** Non-zero material balances, by warehouse then material, paged in SQL. */
	rows(query: TStockValuationQuery): Promise<{ rows: TStockValuationRow[]; total: number }>;
	/** Value per warehouse over the same filter (search ignored: totals are per warehouse). */
	byWarehouse(warehouseId?: string): Promise<TStockValuationWarehouse[]>;
}
