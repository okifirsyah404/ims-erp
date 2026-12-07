import type { IObjectStorage } from '@providers/s3/object-storage';
import { storedImageUrl } from '@shared/media';
import type { TStockUnitRecord, TStockUnitView } from './stock-unit.contract';

/** The warehouse name reads a unit list needs (one grouped call per page each). */
export type TStockUnitNamePort = {
	getNameMap(ids: string[]): Promise<Map<string, string>>;
	getStorageNameMap(ids: string[]): Promise<Map<string, string>>;
};

/**
 * Decorates one page of unit rows (BE-8-2, ERP-0297): warehouse and bin names
 * from the warehouse module contract, the model cover as a signed URL, and
 * the unit cost only for `product:read_cost` holders.
 *
 * @param rows - The page as the repository read it
 * @param canSeeCost - Whether the caller holds `product:read_cost`
 * @param warehouses - The warehouse module contract
 * @param storage - Object storage for the cover URL; without it the URL is `null`
 */
export async function presentStockUnits(
	rows: TStockUnitRecord[],
	canSeeCost: boolean,
	warehouses: TStockUnitNamePort,
	storage?: Pick<IObjectStorage, 'presignGet'>,
): Promise<TStockUnitView[]> {
	const warehouseIds = [...new Set(rows.flatMap((row) => (row.storageWarehouseId ? [row.storageWarehouseId] : [])))];
	const binIds = [...new Set(rows.flatMap((row) => (row.binId ? [row.binId] : [])))];
	const [warehouseNames, binNames] = await Promise.all([
		warehouseIds.length ? warehouses.getNameMap(warehouseIds) : new Map<string, string>(),
		binIds.length ? warehouses.getStorageNameMap(binIds) : new Map<string, string>(),
	]);
	return rows.map(({ imageObjectKey, ...row }) => ({
		...row,
		unitCost: canSeeCost ? row.unitCost : null,
		imageUrl: storage ? storedImageUrl(storage, imageObjectKey) : null,
		storageWarehouseName: row.storageWarehouseId ? (warehouseNames.get(row.storageWarehouseId) ?? null) : null,
		binName: row.binId ? (binNames.get(row.binId) ?? null) : null,
	}));
}
