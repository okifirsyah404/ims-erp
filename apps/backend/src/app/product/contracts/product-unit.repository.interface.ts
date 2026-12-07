import type { IUnitLedgerPort } from '@shared/units/unit-move';
import type { TStockUnitFilter, TStockUnitRecord } from '@shared/units/stock-unit.contract';
import type { TUnitWarehouseValue } from '@shared/units/unit-move';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import type { TProductUnitInsert, TProductUnitSelect } from '@drizzle/schemas/product.schema';
import type { TUnitListQuery } from '@shared/units/unit.contract';

/** Columns a new product unit is written with (the id and timestamps are generated). */
export type TProductUnitCreateData = Omit<TProductUnitInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** Columns `PATCH /products/:id/units/:unitId` may change. */
export type TProductUnitUpdateData = Partial<
	Pick<TProductUnitInsert, 'binId' | 'notes' | 'installationStartedAt' | 'installationFinishedAt'>
>;

/**
 * Persistence contract of `product.product_units` (ADR-0036, BE-9-1).
 *
 * @remarks
 * Own-module table; reads skip soft-deleted rows.
 */
export interface IProductUnitRepository {
	/** ERP-0295: bulk unit writes of receipts, deliveries, returns and manual moves ({@link IUnitLedgerPort}). */
	serialsIn: IUnitLedgerPort['serialsIn'];
	serialsTaken: IUnitLedgerPort['serialsTaken'];
	unitsBySerials: IUnitLedgerPort['unitsBySerials'];
	createUnits: IUnitLedgerPort['createUnits'];
	moveBySerials: IUnitLedgerPort['moveBySerials'];
	/** One filtered page of the units of a model. */
	paginate(productModelId: string, query: TUnitListQuery): Promise<TPaginationResult<TProductUnitSelect>>;
	/** One live unit by id. */
	findById(unitId: string): Promise<TProductUnitSelect | null>;
	/** BE-10-1: live units by id. */
	findByIds(unitIds: string[]): Promise<TProductUnitSelect[]>;
	/** BE-11-1: the live unit with exactly this serial number. */
	findBySerial(serialNumber: string): Promise<TProductUnitSelect | null>;
	/** Whether a live unit already uses the serial number. */
	serialExists(serialNumber: string): Promise<boolean>;
	/** ERP-0295: live units stored in a warehouse (warehouse archive guard). */
	countInWarehouse(warehouseId: string): Promise<number>;
	/** `in_stock` units stored per warehouse (warehouse counts, BE-8-2). */
	countByWarehouses(warehouseIds: string[]): Promise<Array<{ warehouseId: string; value: number }>>;
	/** ERP-0297 (BE-8-2): one page of units across models (Stock page, warehouse detail). */
	paginateStock(filter: TStockUnitFilter): Promise<TPaginationResult<TStockUnitRecord>>;
	/** ERP-0297 (BE-8-2): `in_stock` units and the sum of their `unit_cost` per warehouse (every warehouse when omitted). */
	unitValueByWarehouse(warehouseIds?: string[]): Promise<TUnitWarehouseValue[]>;
	/** Inserts a unit; `tx` joins the caller's transaction (create with a first unit). */
	create(data: TProductUnitCreateData, tx?: TTx): Promise<TProductUnitSelect>;
	/** Applies a partial update to a live unit. */
	update(unitId: string, data: TProductUnitUpdateData): Promise<TProductUnitSelect | null>;
	/** Live units of a model in any status (archive guard). */
	countLive(productModelId: string): Promise<number>;
	/** Units `in_stock` per model, all warehouses (`unitsInStock`). */
	countInStock(productModelIds: string[]): Promise<Map<string, number>>;
	/** Units `in_stock` per model inside one warehouse. */
	countInStockInWarehouse(warehouseId: string, productModelIds: string[]): Promise<Map<string, number>>;
	/** Models with at least one unit `in_stock` in the warehouse. */
	modelIdsInWarehouse(warehouseId: string): Promise<string[]>;
	/** `in_stock` count of every model that has one (stock range filters). */
	inStockTotals(): Promise<Array<{ productModelId: string; count: number }>>;
}
