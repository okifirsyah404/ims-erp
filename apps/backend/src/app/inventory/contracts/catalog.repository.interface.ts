import type { IUnitLedgerPort } from '@shared/units/unit-move';
import type { TStockUnitFilter, TStockUnitRecord } from '@shared/units/stock-unit.contract';
import type { TUnitWarehouseValue } from '@shared/units/unit-move';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import type {
	TComponentModelInsert,
	TComponentModelSelect,
	TComponentUnitInsert,
	TComponentUnitSelect,
	TMaterialInsert,
	TMaterialSelect,
} from '@drizzle/schemas/inventory.schema';
import type { TUnitListQuery } from '@shared/units/unit.contract';
import type { TCatalogListQuery } from './catalog.contract';

/** A component model list row: units in stock over every warehouse, and in one warehouse when filtered. */
export type TComponentModelListRow = TComponentModelSelect & {
	unitsInStock: number;
	quantityOnHand: string | null;
	categoryName: string | null;
	imageUrl?: string | null;
};

/** A material list row: quantity on hand over every warehouse, and in one warehouse when filtered. */
export type TMaterialListRow = TMaterialSelect & {
	/** Decimal string over every warehouse. */
	quantityTotal: string;
	quantityOnHand: string | null;
	categoryName: string | null;
};

/** Slider bounds of a catalog list. */
export type TCatalogRanges = { maxSellingPrice: number; maxStock: number };

export type TComponentModelCreateData = Omit<TComponentModelInsert, 'id' | 'code' | 'createdAt' | 'updatedAt' | 'deletedAt'>;
export type TComponentModelUpdateData = Partial<Omit<TComponentModelInsert, 'id' | 'code' | 'sku' | 'createdAt' | 'updatedAt'>>;
export type TMaterialCreateData = Omit<TMaterialInsert, 'id' | 'code' | 'createdAt' | 'updatedAt' | 'deletedAt'>;
export type TMaterialUpdateData = Partial<Omit<TMaterialInsert, 'id' | 'code' | 'sku' | 'createdAt' | 'updatedAt'>>;
export type TComponentUnitCreateData = Omit<TComponentUnitInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;
export type TComponentUnitUpdateData = Partial<Pick<TComponentUnitInsert, 'binId' | 'notes'>>;
/** A status write (BE-10-1 install and remove): status and storage together. */
export type TComponentUnitStatusData = Pick<TComponentUnitInsert, 'status' | 'storageWarehouseId' | 'binId'>;

/** `inventory.component_models` (ADR-0036). */
export interface IComponentModelRepository {
	paginate(query: TCatalogListQuery): Promise<TPaginationResult<TComponentModelListRow>>;
	ranges(): Promise<TCatalogRanges>;
	findById(id: string): Promise<TComponentModelSelect | null>;
	/** Archived included. */
	findByIds(ids: string[]): Promise<TComponentModelSelect[]>;
	findBySku(organizationId: string | null, sku: string): Promise<TComponentModelSelect | null>;
	searchIds(search: string): Promise<string[]>;
	categoryUsable(categoryId: string): Promise<boolean>;
	categoryNames(ids: string[]): Promise<Map<string, string>>;
	create(data: TComponentModelCreateData, code: string, tx?: TTx): Promise<TComponentModelSelect>;
	update(id: string, data: TComponentModelUpdateData): Promise<TComponentModelSelect | null>;
	archive(id: string): Promise<TComponentModelSelect | null>;
}

/** `inventory.component_units` (ADR-0036). */
export interface IComponentUnitRepository {
	/** ERP-0295: bulk unit writes of receipts, deliveries, returns and manual moves ({@link IUnitLedgerPort}). */
	serialsIn: IUnitLedgerPort['serialsIn'];
	serialsTaken: IUnitLedgerPort['serialsTaken'];
	unitsBySerials: IUnitLedgerPort['unitsBySerials'];
	createUnits: IUnitLedgerPort['createUnits'];
	moveBySerials: IUnitLedgerPort['moveBySerials'];
	paginate(componentModelId: string, query: TUnitListQuery): Promise<TPaginationResult<TComponentUnitSelect>>;
	findById(unitId: string): Promise<TComponentUnitSelect | null>;
	serialExists(serialNumber: string): Promise<boolean>;
	/** ERP-0295: live units stored in a warehouse (warehouse archive guard). */
	countInWarehouse(warehouseId: string): Promise<number>;
	/** `in_stock` units stored per warehouse (warehouse counts, BE-8-2). */
	countByWarehouses(warehouseIds: string[]): Promise<Array<{ warehouseId: string; value: number }>>;
	/** ERP-0297 (BE-8-2): one page of units across models (Stock page, warehouse detail). */
	paginateStock(filter: TStockUnitFilter): Promise<TPaginationResult<TStockUnitRecord>>;
	/** ERP-0297 (BE-8-2): `in_stock` units and the sum of their `unit_cost` per warehouse (every warehouse when omitted). */
	unitValueByWarehouse(warehouseIds?: string[]): Promise<TUnitWarehouseValue[]>;
	create(data: TComponentUnitCreateData, tx?: TTx): Promise<TComponentUnitSelect>;
	update(unitId: string, data: TComponentUnitUpdateData): Promise<TComponentUnitSelect | null>;
	countLive(componentModelId: string): Promise<number>;
	countInStock(componentModelIds: string[]): Promise<Map<string, number>>;
	/** BE-10-1 / BE-11-1: live units by id. */
	findByIds(unitIds: string[]): Promise<TComponentUnitSelect[]>;
	/** BE-11-1: the live unit with exactly this serial number. */
	findBySerial(serialNumber: string): Promise<TComponentUnitSelect | null>;
	/** BE-10-1: ids of live units whose serial number or live model name matches. */
	searchIds(search: string): Promise<string[]>;
	/**
	 * BE-10-1: a guarded status write: applied only while the live unit is in
	 * one of `from`; `tx` joins the caller's transaction.
	 *
	 * @returns The updated row, or `null` when the guard did not match
	 */
	transition(unitId: string, from: readonly string[], data: TComponentUnitStatusData, tx?: TTx): Promise<TComponentUnitSelect | null>;
}

/** `inventory.materials` (ADR-0036). */
export interface IMaterialRepository {
	paginate(query: TCatalogListQuery): Promise<TPaginationResult<TMaterialListRow>>;
	ranges(): Promise<TCatalogRanges>;
	findById(id: string): Promise<TMaterialSelect | null>;
	findByIds(ids: string[]): Promise<TMaterialSelect[]>;
	findBySku(organizationId: string | null, sku: string): Promise<TMaterialSelect | null>;
	searchIds(search: string): Promise<string[]>;
	categoryUsable(categoryId: string): Promise<boolean>;
	categoryNames(ids: string[]): Promise<Map<string, string>>;
	/** Quantity on hand over every warehouse per material (decimal strings). */
	quantityTotals(ids: string[]): Promise<Map<string, string>>;
	/** Warehouses holding a positive quantity of the material (BE-9-2 storage change guard). */
	warehousesHolding(id: string): Promise<string[]>;
	/** Live materials whose storage warehouse is this one (BE-9-2 warehouse archive guard). */
	limitedToWarehouse(warehouseId: string): Promise<Array<Pick<TMaterialSelect, 'id' | 'code' | 'name'>>>;
	create(data: TMaterialCreateData, code: string, tx?: TTx): Promise<TMaterialSelect>;
	update(id: string, data: TMaterialUpdateData): Promise<TMaterialSelect | null>;
	archive(id: string): Promise<TMaterialSelect | null>;
}
