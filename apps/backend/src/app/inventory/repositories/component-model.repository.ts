import type { TTx } from '@drizzle/types';
import { DRIZZLE_TOKEN } from '@di/provider';
import {
	componentCategories,
	componentModels,
	componentUnits,
	type TComponentModelSelect,
} from '@drizzle/schemas/inventory.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lte, max, notInArray, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { TCatalogListQuery } from '../contracts/catalog.contract';
import type {
	IComponentModelRepository,
	TCatalogRanges,
	TComponentModelCreateData,
	TComponentModelListRow,
	TComponentModelUpdateData,
} from '../contracts/catalog.repository.interface';
import { rangeFilter } from '../utils/catalog-range';

/** Drizzle implementation of {@link IComponentModelRepository}. */
@injectable()
export class ComponentModelRepository implements IComponentModelRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	/** Units `in_stock` per model over every warehouse. */
	private async inStockTotals(warehouseId?: string): Promise<Map<string, number>> {
		const rows = await this.database
			.select({ id: componentUnits.componentModelId, value: count() })
			.from(componentUnits)
			.where(
				and(
					eq(componentUnits.status, 'in_stock'),
					isNull(componentUnits.deletedAt),
					warehouseId ? eq(componentUnits.storageWarehouseId, warehouseId) : undefined,
				),
			)
			.groupBy(componentUnits.componentModelId);
		return new Map(rows.map((row) => [row.id, row.value]));
	}

	async paginate(query: TCatalogListQuery): Promise<TPaginationResult<TComponentModelListRow>> {
		const totals = await this.inStockTotals();
		const inWarehouse = query.warehouseId ? await this.inStockTotals(query.warehouseId) : undefined;
		const stock = rangeFilter(totals, query.minStock, query.maxStock);
		const filters = [
			query.includeArchived ? undefined : isNull(componentModels.deletedAt),
			query.categoryId ? eq(componentModels.categoryId, query.categoryId) : undefined,
			query.status === 'inactive'
				? eq(componentModels.isActive, false)
				: query.status === 'active' || (query.status === undefined && query.activeOnly)
					? eq(componentModels.isActive, true)
					: undefined,
			query.minPrice === undefined ? undefined : gte(componentModels.sellingPrice, query.minPrice),
			query.maxPrice === undefined ? undefined : lte(componentModels.sellingPrice, query.maxPrice),
			!stock
				? undefined
				: stock.mode === 'notIn'
					? stock.ids.length > 0
						? notInArray(componentModels.id, stock.ids)
						: undefined
					: stock.ids.length > 0
						? inArray(componentModels.id, stock.ids)
						: sql`false`,
			inWarehouse ? (inWarehouse.size > 0 ? inArray(componentModels.id, [...inWarehouse.keys()]) : sql`false`) : undefined,
			query.search
				? or(
						ilike(componentModels.sku, `%${query.search}%`),
						ilike(componentModels.name, `%${query.search}%`),
						ilike(componentModels.brand, `%${query.search}%`),
					)
				: undefined,
		].filter(Boolean);
		const where = filters.length > 0 ? and(...filters) : undefined;
		const column =
			query.sortBy === 'code' ? componentModels.code : query.sortBy === 'price' ? componentModels.sellingPrice : componentModels.name;
		const direction = query.sortDir === 'desc' ? desc : asc;
		const [{ value: total }] = await this.database.select({ value: count() }).from(componentModels).where(where);
		const rows = await this.database
			.select({ model: componentModels, categoryName: componentCategories.name })
			.from(componentModels)
			.leftJoin(componentCategories, eq(componentCategories.id, componentModels.categoryId))
			.where(where)
			.orderBy(direction(column), asc(componentModels.name))
			.limit(query.limit)
			.offset((query.page - 1) * query.limit);
		return paginationResult(
			query,
			total,
			rows.map(({ model, categoryName }) => ({
				...model,
				categoryName: categoryName ?? null,
				unitsInStock: totals.get(model.id) ?? 0,
				quantityOnHand: inWarehouse ? String(inWarehouse.get(model.id) ?? 0) : null,
			})),
		);
	}

	async ranges(): Promise<TCatalogRanges> {
		const [{ maxPrice }] = await this.database
			.select({ maxPrice: max(componentModels.sellingPrice) })
			.from(componentModels)
			.where(isNull(componentModels.deletedAt));
		const totals = await this.inStockTotals();
		return { maxSellingPrice: Number(maxPrice ?? 0), maxStock: Math.max(0, ...totals.values()) };
	}

	async findById(id: string): Promise<TComponentModelSelect | null> {
		const [row] = await this.database
			.select()
			.from(componentModels)
			.where(and(eq(componentModels.id, id), isNull(componentModels.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async findByIds(ids: string[]): Promise<TComponentModelSelect[]> {
		if (ids.length === 0) return [];
		return this.database.select().from(componentModels).where(inArray(componentModels.id, ids));
	}

	async findBySku(organizationId: string | null, sku: string): Promise<TComponentModelSelect | null> {
		const [row] = await this.database
			.select()
			.from(componentModels)
			.where(
				and(
					isNull(componentModels.deletedAt),
					eq(componentModels.sku, sku),
					organizationId === null ? isNull(componentModels.organizationId) : eq(componentModels.organizationId, organizationId),
				),
			)
			.limit(1);
		return row ?? null;
	}

	async searchIds(search: string): Promise<string[]> {
		const rows = await this.database
			.select({ id: componentModels.id })
			.from(componentModels)
			.where(
				and(
					isNull(componentModels.deletedAt),
					or(ilike(componentModels.sku, `%${search}%`), ilike(componentModels.name, `%${search}%`)),
				),
			);
		return rows.map((row) => row.id);
	}

	async categoryUsable(categoryId: string): Promise<boolean> {
		const [row] = await this.database
			.select({ id: componentCategories.id })
			.from(componentCategories)
			.where(and(eq(componentCategories.id, categoryId), isNull(componentCategories.deletedAt), eq(componentCategories.isActive, true)))
			.limit(1);
		return row !== undefined;
	}

	async categoryNames(ids: string[]): Promise<Map<string, string>> {
		if (ids.length === 0) return new Map();
		const rows = await this.database
			.select({ id: componentCategories.id, name: componentCategories.name })
			.from(componentCategories)
			.where(inArray(componentCategories.id, ids));
		return new Map(rows.map((row) => [row.id, row.name]));
	}

	async create(data: TComponentModelCreateData, code: string, tx?: TTx): Promise<TComponentModelSelect> {
		const [row] = await (tx ?? this.database)
			.insert(componentModels)
			.values({ ...data, code, createdAt: new Date() } as never)
			.returning();
		return row as TComponentModelSelect;
	}

	async update(id: string, data: TComponentModelUpdateData): Promise<TComponentModelSelect | null> {
		if (Object.keys(data).length === 0) return this.findById(id);
		const [row] = await this.database
			.update(componentModels)
			.set({ ...data, updatedAt: new Date() } as never)
			.where(and(eq(componentModels.id, id), isNull(componentModels.deletedAt)))
			.returning();
		return row ?? null;
	}

	async archive(id: string): Promise<TComponentModelSelect | null> {
		const [row] = await this.database
			.update(componentModels)
			.set({ deletedAt: new Date() })
			.where(and(eq(componentModels.id, id), isNull(componentModels.deletedAt)))
			.returning();
		return row ?? null;
	}
}
