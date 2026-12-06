import type { TTx } from '@drizzle/types';
import { DRIZZLE_TOKEN } from '@di/provider';
import { productUnits, type TProductUnitSelect } from '@drizzle/schemas/product.schema';
import type { TPaginationResult } from '@ims-erp/common';
import type { TUnitListQuery } from '@shared/units/unit.contract';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, ilike, inArray, isNull } from 'drizzle-orm';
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
