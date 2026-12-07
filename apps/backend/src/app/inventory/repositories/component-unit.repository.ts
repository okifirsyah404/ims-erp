import type { TTx } from '@drizzle/types';
import { DRIZZLE_TOKEN } from '@di/provider';
import { componentModels, componentUnits, type TComponentUnitSelect } from '@drizzle/schemas/inventory.schema';
import type { TStockUnitFilter, TStockUnitRecord } from '@shared/units/stock-unit.contract';
import type { TPaginationResult } from '@ims-erp/common';
import type { TUnitListQuery } from '@shared/units/unit.contract';
import type { TNewUnit, TUnitMove, TUnitRef, TUnitWarehouseValue } from '@shared/units/unit-move';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type {
	IComponentUnitRepository,
	TComponentUnitCreateData,
	TComponentUnitStatusData,
	TComponentUnitUpdateData,
} from '../contracts/catalog.repository.interface';

/** Drizzle implementation of {@link IComponentUnitRepository} (`inventory.component_units`). */
@injectable()
export class ComponentUnitRepository implements IComponentUnitRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	async unitValueByWarehouse(warehouseIds?: string[]): Promise<TUnitWarehouseValue[]> {
		if (warehouseIds && warehouseIds.length === 0) return [];
		const rows = await this.database
			.select({
				warehouseId: componentUnits.storageWarehouseId,
				units: count(),
				value: sql<string>`coalesce(sum(${componentUnits.unitCost}), 0)`,
			})
			.from(componentUnits)
			.where(
				and(
					eq(componentUnits.status, 'in_stock'),
					isNull(componentUnits.deletedAt),
					warehouseIds ? inArray(componentUnits.storageWarehouseId, warehouseIds) : sql`${componentUnits.storageWarehouseId} is not null`,
				),
			)
			.groupBy(componentUnits.storageWarehouseId);
		return rows.flatMap((row) => (row.warehouseId ? [{ warehouseId: row.warehouseId, units: row.units, value: Number(row.value) }] : []));
	}

	/**
	 * ERP-0322 (BE-8-2): one page of component units across models, with the model
	 * name, SKU and cover; filtered, sorted and paged in SQL.
	 */
	async paginateStock(filter: TStockUnitFilter): Promise<TPaginationResult<TStockUnitRecord>> {
		if (filter.warehouseIds && filter.warehouseIds.length === 0) return paginationResult(filter, 0, []);
		const pattern = filter.search ? `%${filter.search}%` : undefined;
		const where = and(
			isNull(componentUnits.deletedAt),
			eq(componentUnits.status, filter.status as never),
			filter.warehouseIds ? inArray(componentUnits.storageWarehouseId, filter.warehouseIds) : undefined,
			filter.modelId ? eq(componentUnits.componentModelId, filter.modelId) : undefined,
			filter.categoryId ? eq(componentModels.categoryId, filter.categoryId) : undefined,
			filter.binId ? eq(componentUnits.binId, filter.binId) : undefined,
			pattern ? or(ilike(componentUnits.serialNumber, pattern), ilike(componentModels.name, pattern), ilike(componentModels.sku, pattern)) : undefined,
		);
		const column =
			filter.sortBy === 'itemName' ? componentModels.name : filter.sortBy === 'acquiredOn' ? componentUnits.acquiredOn : componentUnits.serialNumber;
		const direction = filter.sortDir === 'desc' ? desc : asc;
		const [{ value: total }] = await this.database
			.select({ value: count() })
			.from(componentUnits)
			.innerJoin(componentModels, eq(componentModels.id, componentUnits.componentModelId))
			.where(where);
		const rows = await this.database
			.select({
				id: componentUnits.id,
				serialNumber: componentUnits.serialNumber,
				status: componentUnits.status,
				itemId: componentModels.id,
				itemName: componentModels.name,
				itemSku: componentModels.sku,
				imageObjectKey: componentModels.imageObjectKey,
				storageWarehouseId: componentUnits.storageWarehouseId,
				binId: componentUnits.binId,
				acquiredOn: componentUnits.acquiredOn,
				supplierWarrantyExpiresOn: componentUnits.supplierWarrantyExpiresOn,
				unitCost: componentUnits.unitCost,
			})
			.from(componentUnits)
			.innerJoin(componentModels, eq(componentModels.id, componentUnits.componentModelId))
			.where(where)
			.orderBy(direction(column), asc(componentUnits.serialNumber), asc(componentUnits.id))
			.limit(filter.limit)
			.offset((filter.page - 1) * filter.limit);
		return paginationResult(filter, total, rows as TStockUnitRecord[]);
	}

	async paginate(componentModelId: string, query: TUnitListQuery): Promise<TPaginationResult<TComponentUnitSelect>> {
		const where = and(
			eq(componentUnits.componentModelId, componentModelId),
			isNull(componentUnits.deletedAt),
			query.status ? eq(componentUnits.status, query.status) : undefined,
			query.storageWarehouseId ? eq(componentUnits.storageWarehouseId, query.storageWarehouseId) : undefined,
			query.serialNumber ? ilike(componentUnits.serialNumber, `%${query.serialNumber}%`) : undefined,
		);
		const column =
			query.sortBy === 'status'
				? componentUnits.status
				: query.sortBy === 'acquiredOn'
					? componentUnits.acquiredOn
					: query.sortBy === 'createdAt'
						? componentUnits.createdAt
						: componentUnits.serialNumber;
		const direction = query.sortDir === 'desc' ? desc : asc;
		const [{ value: total }] = await this.database.select({ value: count() }).from(componentUnits).where(where);
		const rows = await this.database
			.select()
			.from(componentUnits)
			.where(where)
			.orderBy(direction(column), asc(componentUnits.serialNumber))
			.limit(query.limit)
			.offset((query.page - 1) * query.limit);
		return paginationResult(query, total, rows);
	}

	async findById(unitId: string): Promise<TComponentUnitSelect | null> {
		const [row] = await this.database
			.select()
			.from(componentUnits)
			.where(and(eq(componentUnits.id, unitId), isNull(componentUnits.deletedAt)))
			.limit(1);
		return row ?? null;
	}

async serialsIn(modelId: string, warehouseId: string, statuses: readonly string[]): Promise<string[]> {
		if (statuses.length === 0) return [];
		const rows = await this.database
			.select({ serialNumber: componentUnits.serialNumber })
			.from(componentUnits)
			.where(
				and(
					eq(componentUnits.componentModelId, modelId),
					eq(componentUnits.storageWarehouseId, warehouseId),
					inArray(componentUnits.status, [...statuses]),
					isNull(componentUnits.deletedAt),
				),
			)
			.orderBy(asc(componentUnits.serialNumber));
		return rows.map((row) => row.serialNumber);
	}

	async unitsBySerials(modelId: string, serials: readonly string[], statuses?: readonly string[]): Promise<TUnitRef[]> {
		if (serials.length === 0) return [];
		return this.database
			.select({ id: componentUnits.id, serialNumber: componentUnits.serialNumber, unitCost: componentUnits.unitCost })
			.from(componentUnits)
			.where(
				and(
					eq(componentUnits.componentModelId, modelId),
					inArray(componentUnits.serialNumber, [...serials]),
					statuses ? inArray(componentUnits.status, [...statuses] as never) : undefined,
					isNull(componentUnits.deletedAt),
				),
			);
	}

	async serialsTaken(serials: readonly string[]): Promise<string[]> {
		if (serials.length === 0) return [];
		const rows = await this.database
			.select({ serialNumber: componentUnits.serialNumber })
			.from(componentUnits)
			.where(and(inArray(componentUnits.serialNumber, [...serials]), isNull(componentUnits.deletedAt)));
		return rows.map((row) => row.serialNumber);
	}

	async createUnits(modelId: string, units: readonly TNewUnit[], tx?: TTx): Promise<TUnitRef[]> {
		if (units.length === 0) return [];
		const now = new Date();
		return (tx ?? this.database)
			.insert(componentUnits)
			.values(units.map((unit) => ({ ...unit, componentModelId: modelId, status: 'in_stock', createdAt: now })) as never)
			.returning({ id: componentUnits.id, serialNumber: componentUnits.serialNumber, unitCost: componentUnits.unitCost });
	}

	async moveBySerials(modelId: string, serials: readonly string[], move: TUnitMove, tx?: TTx): Promise<TUnitRef[]> {
		if (serials.length === 0) return [];
		return (tx ?? this.database)
			.update(componentUnits)
			.set({
				status: move.to,
				storageWarehouseId: move.storageWarehouseId,
				binId: move.binId,
				movementId: move.movementId,
				...(move.customerId !== undefined ? { customerId: move.customerId } : {}),
				...(move.warrantyExpiresOn ? { warrantyExpiresOn: move.warrantyExpiresOn } : {}),
				updatedAt: new Date(),
			} as never)
			.where(
				and(
					eq(componentUnits.componentModelId, modelId),
					inArray(componentUnits.serialNumber, [...serials]),
					inArray(componentUnits.status, [...move.from]),
					move.fromWarehouseId ? eq(componentUnits.storageWarehouseId, move.fromWarehouseId) : undefined,
					move.fromCustomerId ? eq(componentUnits.customerId, move.fromCustomerId) : undefined,
					isNull(componentUnits.deletedAt),
				),
			)
			.returning({ id: componentUnits.id, serialNumber: componentUnits.serialNumber, unitCost: componentUnits.unitCost });
	}

	async serialExists(serialNumber: string): Promise<boolean> {
		const [row] = await this.database
			.select({ id: componentUnits.id })
			.from(componentUnits)
			.where(and(eq(componentUnits.serialNumber, serialNumber), isNull(componentUnits.deletedAt)))
			.limit(1);
		return row !== undefined;
	}

	async create(data: TComponentUnitCreateData, tx?: TTx): Promise<TComponentUnitSelect> {
		const [row] = await (tx ?? this.database)
			.insert(componentUnits)
			.values({ ...data, createdAt: new Date() } as never)
			.returning();
		return row as TComponentUnitSelect;
	}

	async update(unitId: string, data: TComponentUnitUpdateData): Promise<TComponentUnitSelect | null> {
		if (Object.keys(data).length === 0) return this.findById(unitId);
		const [row] = await this.database
			.update(componentUnits)
			.set({ ...data, updatedAt: new Date() } as never)
			.where(and(eq(componentUnits.id, unitId), isNull(componentUnits.deletedAt)))
			.returning();
		return row ?? null;
	}

	/** ERP-0320: live units stored in a warehouse (warehouse archive guard). */
	async countInWarehouse(warehouseId: string): Promise<number> {
		const [{ value }] = await this.database
			.select({ value: count() })
			.from(componentUnits)
			.where(and(eq(componentUnits.storageWarehouseId, warehouseId), isNull(componentUnits.deletedAt)));
		return value;
	}

	/** BE-8-2: `in_stock` units stored in each of these warehouses (warehouse counts). */
	async countByWarehouses(warehouseIds: string[]): Promise<Array<{ warehouseId: string; value: number }>> {
		if (warehouseIds.length === 0) return [];
		const rows = await this.database
			.select({ warehouseId: componentUnits.storageWarehouseId, value: count() })
			.from(componentUnits)
			.where(and(inArray(componentUnits.storageWarehouseId, warehouseIds), eq(componentUnits.status, 'in_stock'), isNull(componentUnits.deletedAt)))
			.groupBy(componentUnits.storageWarehouseId);
		return rows.flatMap((row) => (row.warehouseId ? [{ warehouseId: row.warehouseId, value: row.value }] : []));
	}

	async countLive(componentModelId: string): Promise<number> {
		const [{ value }] = await this.database
			.select({ value: count() })
			.from(componentUnits)
			.where(and(eq(componentUnits.componentModelId, componentModelId), isNull(componentUnits.deletedAt)));
		return value;
	}

	async findByIds(unitIds: string[]): Promise<TComponentUnitSelect[]> {
		if (unitIds.length === 0) return [];
		return this.database
			.select()
			.from(componentUnits)
			.where(and(inArray(componentUnits.id, unitIds), isNull(componentUnits.deletedAt)));
	}

	async findBySerial(serialNumber: string): Promise<TComponentUnitSelect | null> {
		const [row] = await this.database
			.select()
			.from(componentUnits)
			.where(and(eq(componentUnits.serialNumber, serialNumber), isNull(componentUnits.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async searchIds(search: string): Promise<string[]> {
		const rows = await this.database
			.select({ id: componentUnits.id })
			.from(componentUnits)
			.innerJoin(componentModels, eq(componentModels.id, componentUnits.componentModelId))
			.where(
				and(
					isNull(componentUnits.deletedAt),
					or(ilike(componentUnits.serialNumber, `%${search}%`), ilike(componentModels.name, `%${search}%`)),
				),
			);
		return rows.map((row) => row.id);
	}

	async transition(
		unitId: string,
		from: readonly string[],
		data: TComponentUnitStatusData,
		tx?: TTx,
	): Promise<TComponentUnitSelect | null> {
		const [row] = await (tx ?? this.database)
			.update(componentUnits)
			.set({ ...data, updatedAt: new Date() })
			.where(and(eq(componentUnits.id, unitId), isNull(componentUnits.deletedAt), inArray(componentUnits.status, [...from])))
			.returning();
		return (row as TComponentUnitSelect | undefined) ?? null;
	}

	async countInStock(componentModelIds: string[]): Promise<Map<string, number>> {
		if (componentModelIds.length === 0) return new Map();
		const rows = await this.database
			.select({ id: componentUnits.componentModelId, value: count() })
			.from(componentUnits)
			.where(
				and(
					inArray(componentUnits.componentModelId, componentModelIds),
					eq(componentUnits.status, 'in_stock'),
					isNull(componentUnits.deletedAt),
				),
			)
			.groupBy(componentUnits.componentModelId);
		return new Map(rows.map((row) => [row.id, row.value]));
	}
}
