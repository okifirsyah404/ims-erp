import type { TTx } from '@drizzle/types';
import { DRIZZLE_TOKEN } from '@di/provider';
import { productModels, productUnits, type TProductUnitSelect } from '@drizzle/schemas/product.schema';
import type { TStockUnitFilter, TStockUnitRecord } from '@shared/units/stock-unit.contract';
import type { TPaginationResult } from '@ims-erp/common';
import type { TUnitListQuery } from '@shared/units/unit.contract';
import type { TNewUnit, TUnitMove, TUnitRef, TUnitWarehouseValue } from '@shared/units/unit-move';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type {
	IProductUnitRepository,
	TProductUnitCreateData,
	TProductUnitUpdateData,
} from '../contracts/product-unit.repository.interface';

/** Drizzle implementation of {@link IProductUnitRepository}. */
@injectable()
export class ProductUnitRepository implements IProductUnitRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	async unitValueByWarehouse(warehouseIds?: string[]): Promise<TUnitWarehouseValue[]> {
		if (warehouseIds && warehouseIds.length === 0) return [];
		const rows = await this.database
			.select({
				warehouseId: productUnits.storageWarehouseId,
				units: count(),
				value: sql<string>`coalesce(sum(${productUnits.unitCost}), 0)`,
			})
			.from(productUnits)
			.where(
				and(
					eq(productUnits.status, 'in_stock'),
					isNull(productUnits.deletedAt),
					warehouseIds ? inArray(productUnits.storageWarehouseId, warehouseIds) : sql`${productUnits.storageWarehouseId} is not null`,
				),
			)
			.groupBy(productUnits.storageWarehouseId);
		return rows.flatMap((row) => (row.warehouseId ? [{ warehouseId: row.warehouseId, units: row.units, value: Number(row.value) }] : []));
	}

	/**
	 * ERP-0297 (BE-8-2): one page of product units across models, with the model
	 * name, SKU and cover; filtered, sorted and paged in SQL.
	 */
	async paginateStock(filter: TStockUnitFilter): Promise<TPaginationResult<TStockUnitRecord>> {
		if (filter.warehouseIds && filter.warehouseIds.length === 0) return paginationResult(filter, 0, []);
		const pattern = filter.search ? `%${filter.search}%` : undefined;
		const where = and(
			isNull(productUnits.deletedAt),
			eq(productUnits.status, filter.status as never),
			filter.warehouseIds ? inArray(productUnits.storageWarehouseId, filter.warehouseIds) : undefined,
			filter.modelId ? eq(productUnits.productModelId, filter.modelId) : undefined,
			filter.categoryId ? eq(productModels.productCategoryId, filter.categoryId) : undefined,
			filter.binId ? eq(productUnits.binId, filter.binId) : undefined,
			pattern ? or(ilike(productUnits.serialNumber, pattern), ilike(productModels.name, pattern), ilike(productModels.sku, pattern)) : undefined,
		);
		const column =
			filter.sortBy === 'itemName' ? productModels.name : filter.sortBy === 'acquiredOn' ? productUnits.acquiredOn : productUnits.serialNumber;
		const direction = filter.sortDir === 'desc' ? desc : asc;
		const [{ value: total }] = await this.database
			.select({ value: count() })
			.from(productUnits)
			.innerJoin(productModels, eq(productModels.id, productUnits.productModelId))
			.where(where);
		const rows = await this.database
			.select({
				id: productUnits.id,
				serialNumber: productUnits.serialNumber,
				status: productUnits.status,
				itemId: productModels.id,
				itemName: productModels.name,
				itemSku: productModels.sku,
				imageObjectKey: productModels.imageObjectKey,
				storageWarehouseId: productUnits.storageWarehouseId,
				binId: productUnits.binId,
				acquiredOn: productUnits.acquiredOn,
				supplierWarrantyExpiresOn: productUnits.supplierWarrantyExpiresOn,
				unitCost: productUnits.unitCost,
			})
			.from(productUnits)
			.innerJoin(productModels, eq(productModels.id, productUnits.productModelId))
			.where(where)
			.orderBy(direction(column), asc(productUnits.serialNumber), asc(productUnits.id))
			.limit(filter.limit)
			.offset((filter.page - 1) * filter.limit);
		return paginationResult(filter, total, rows as TStockUnitRecord[]);
	}

	async paginate(productModelId: string, query: TUnitListQuery): Promise<TPaginationResult<TProductUnitSelect>> {
		const where = and(
			eq(productUnits.productModelId, productModelId),
			isNull(productUnits.deletedAt),
			query.status ? eq(productUnits.status, query.status) : undefined,
			query.storageWarehouseId ? eq(productUnits.storageWarehouseId, query.storageWarehouseId) : undefined,
			query.serialNumber ? ilike(productUnits.serialNumber, `%${query.serialNumber}%`) : undefined,
		);
		const column =
			query.sortBy === 'status'
				? productUnits.status
				: query.sortBy === 'acquiredOn'
					? productUnits.acquiredOn
					: query.sortBy === 'createdAt'
						? productUnits.createdAt
						: productUnits.serialNumber;
		const direction = query.sortDir === 'desc' ? desc : asc;
		const [{ value: total }] = await this.database.select({ value: count() }).from(productUnits).where(where);
		const rows = await this.database
			.select()
			.from(productUnits)
			.where(where)
			.orderBy(direction(column), asc(productUnits.serialNumber))
			.limit(query.limit)
			.offset((query.page - 1) * query.limit);
		return paginationResult(query, total, rows);
	}

	async findById(unitId: string): Promise<TProductUnitSelect | null> {
		const [row] = await this.database
			.select()
			.from(productUnits)
			.where(and(eq(productUnits.id, unitId), isNull(productUnits.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async findByIds(unitIds: string[]): Promise<TProductUnitSelect[]> {
		if (unitIds.length === 0) return [];
		return this.database
			.select()
			.from(productUnits)
			.where(and(inArray(productUnits.id, unitIds), isNull(productUnits.deletedAt)));
	}

	async findBySerial(serialNumber: string): Promise<TProductUnitSelect | null> {
		const [row] = await this.database
			.select()
			.from(productUnits)
			.where(and(eq(productUnits.serialNumber, serialNumber), isNull(productUnits.deletedAt)))
			.limit(1);
		return row ?? null;
	}

async serialsIn(modelId: string, warehouseId: string, statuses: readonly string[]): Promise<string[]> {
		if (statuses.length === 0) return [];
		const rows = await this.database
			.select({ serialNumber: productUnits.serialNumber })
			.from(productUnits)
			.where(
				and(
					eq(productUnits.productModelId, modelId),
					eq(productUnits.storageWarehouseId, warehouseId),
					inArray(productUnits.status, [...statuses]),
					isNull(productUnits.deletedAt),
				),
			)
			.orderBy(asc(productUnits.serialNumber));
		return rows.map((row) => row.serialNumber);
	}

	async unitsBySerials(modelId: string, serials: readonly string[], statuses?: readonly string[]): Promise<TUnitRef[]> {
		if (serials.length === 0) return [];
		return this.database
			.select({ id: productUnits.id, serialNumber: productUnits.serialNumber, unitCost: productUnits.unitCost })
			.from(productUnits)
			.where(
				and(
					eq(productUnits.productModelId, modelId),
					inArray(productUnits.serialNumber, [...serials]),
					statuses ? inArray(productUnits.status, [...statuses] as never) : undefined,
					isNull(productUnits.deletedAt),
				),
			);
	}

	async serialsTaken(serials: readonly string[]): Promise<string[]> {
		if (serials.length === 0) return [];
		const rows = await this.database
			.select({ serialNumber: productUnits.serialNumber })
			.from(productUnits)
			.where(and(inArray(productUnits.serialNumber, [...serials]), isNull(productUnits.deletedAt)));
		return rows.map((row) => row.serialNumber);
	}

	async createUnits(modelId: string, units: readonly TNewUnit[], tx?: TTx): Promise<TUnitRef[]> {
		if (units.length === 0) return [];
		const now = new Date();
		return (tx ?? this.database)
			.insert(productUnits)
			.values(units.map((unit) => ({ ...unit, productModelId: modelId, status: 'in_stock', createdAt: now })) as never)
			.returning({ id: productUnits.id, serialNumber: productUnits.serialNumber, unitCost: productUnits.unitCost });
	}

	async moveBySerials(modelId: string, serials: readonly string[], move: TUnitMove, tx?: TTx): Promise<TUnitRef[]> {
		if (serials.length === 0) return [];
		return (tx ?? this.database)
			.update(productUnits)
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
					eq(productUnits.productModelId, modelId),
					inArray(productUnits.serialNumber, [...serials]),
					inArray(productUnits.status, [...move.from]),
					move.fromWarehouseId ? eq(productUnits.storageWarehouseId, move.fromWarehouseId) : undefined,
					move.fromCustomerId ? eq(productUnits.customerId, move.fromCustomerId) : undefined,
					isNull(productUnits.deletedAt),
				),
			)
			.returning({ id: productUnits.id, serialNumber: productUnits.serialNumber, unitCost: productUnits.unitCost });
	}

	async serialExists(serialNumber: string): Promise<boolean> {
		const [row] = await this.database
			.select({ id: productUnits.id })
			.from(productUnits)
			.where(and(eq(productUnits.serialNumber, serialNumber), isNull(productUnits.deletedAt)))
			.limit(1);
		return row !== undefined;
	}

	async create(data: TProductUnitCreateData, tx?: TTx): Promise<TProductUnitSelect> {
		const [row] = await (tx ?? this.database)
			.insert(productUnits)
			.values({ ...data, createdAt: new Date() } as never)
			.returning();
		return row as TProductUnitSelect;
	}

	async update(unitId: string, data: TProductUnitUpdateData): Promise<TProductUnitSelect | null> {
		if (Object.keys(data).length === 0) return this.findById(unitId);
		const [row] = await this.database
			.update(productUnits)
			.set({ ...data, updatedAt: new Date() } as never)
			.where(and(eq(productUnits.id, unitId), isNull(productUnits.deletedAt)))
			.returning();
		return row ?? null;
	}

	/** ERP-0295: live units stored in a warehouse (warehouse archive guard). */
	async countInWarehouse(warehouseId: string): Promise<number> {
		const [{ value }] = await this.database
			.select({ value: count() })
			.from(productUnits)
			.where(and(eq(productUnits.storageWarehouseId, warehouseId), isNull(productUnits.deletedAt)));
		return value;
	}

	/** BE-8-2: `in_stock` units stored in each of these warehouses (warehouse counts). */
	async countByWarehouses(warehouseIds: string[]): Promise<Array<{ warehouseId: string; value: number }>> {
		if (warehouseIds.length === 0) return [];
		const rows = await this.database
			.select({ warehouseId: productUnits.storageWarehouseId, value: count() })
			.from(productUnits)
			.where(and(inArray(productUnits.storageWarehouseId, warehouseIds), eq(productUnits.status, 'in_stock'), isNull(productUnits.deletedAt)))
			.groupBy(productUnits.storageWarehouseId);
		return rows.flatMap((row) => (row.warehouseId ? [{ warehouseId: row.warehouseId, value: row.value }] : []));
	}

	async countLive(productModelId: string): Promise<number> {
		const [{ value }] = await this.database
			.select({ value: count() })
			.from(productUnits)
			.where(and(eq(productUnits.productModelId, productModelId), isNull(productUnits.deletedAt)));
		return value;
	}

	async countInStock(productModelIds: string[]): Promise<Map<string, number>> {
		if (productModelIds.length === 0) return new Map();
		const rows = await this.database
			.select({ id: productUnits.productModelId, value: count() })
			.from(productUnits)
			.where(
				and(
					inArray(productUnits.productModelId, productModelIds),
					eq(productUnits.status, 'in_stock'),
					isNull(productUnits.deletedAt),
				),
			)
			.groupBy(productUnits.productModelId);
		return new Map(rows.map((row) => [row.id, row.value]));
	}

	async countInStockInWarehouse(warehouseId: string, productModelIds: string[]): Promise<Map<string, number>> {
		if (productModelIds.length === 0) return new Map();
		const rows = await this.database
			.select({ id: productUnits.productModelId, value: count() })
			.from(productUnits)
			.where(
				and(
					inArray(productUnits.productModelId, productModelIds),
					eq(productUnits.storageWarehouseId, warehouseId),
					eq(productUnits.status, 'in_stock'),
					isNull(productUnits.deletedAt),
				),
			)
			.groupBy(productUnits.productModelId);
		return new Map(rows.map((row) => [row.id, row.value]));
	}

	async modelIdsInWarehouse(warehouseId: string): Promise<string[]> {
		const rows = await this.database
			.selectDistinct({ id: productUnits.productModelId })
			.from(productUnits)
			.where(
				and(
					eq(productUnits.storageWarehouseId, warehouseId),
					eq(productUnits.status, 'in_stock'),
					isNull(productUnits.deletedAt),
				),
			);
		return rows.map((row) => row.id);
	}

	async inStockTotals(): Promise<Array<{ productModelId: string; count: number }>> {
		const rows = await this.database
			.select({ productModelId: productUnits.productModelId, count: count() })
			.from(productUnits)
			.where(and(eq(productUnits.status, 'in_stock'), isNull(productUnits.deletedAt)))
			.groupBy(productUnits.productModelId);
		return rows;
	}
}
