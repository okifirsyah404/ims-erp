import type { TTx } from '@drizzle/types';
import { DRIZZLE_TOKEN } from '@di/provider';
import {
	materialCategories,
	materials,
	stocks,
	type TMaterialSelect,
} from '@drizzle/schemas/inventory.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNull, lte, max, notInArray, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { TCatalogListQuery } from '../contracts/catalog.contract';
import type {
	IMaterialRepository,
	TCatalogRanges,
	TMaterialCreateData,
	TMaterialListRow,
	TMaterialUpdateData,
} from '../contracts/catalog.repository.interface';
import { rangeFilter } from '../utils/catalog-range';

/** Drizzle implementation of {@link IMaterialRepository}. */
@injectable()
export class MaterialRepository implements IMaterialRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	/**
	 * Quantity on hand per material, over every warehouse or one.
	 *
	 * @remarks
	 * Balances are still keyed by `product_id` (= the material id, ERP-0290
	 * copied the ids) until phase I6 moves the stock scope to `material_id`, so
	 * the sum reads `product_id` restricted to material ids.
	 */
	private async onHand(ids: string[] | undefined, warehouseId?: string): Promise<Map<string, number>> {
		const rows = await this.database
			.select({ id: stocks.productId, value: sql<string>`coalesce(sum(${stocks.quantityOnHand}), 0)` })
			.from(stocks)
			.where(
				and(
					ids ? inArray(stocks.productId, ids) : inArray(stocks.productId, this.database.select({ id: materials.id }).from(materials)),
					warehouseId ? eq(stocks.warehouseId, warehouseId) : undefined,
				),
			)
			.groupBy(stocks.productId);
		return new Map(rows.flatMap((row) => (row.id ? [[row.id, Number(row.value)] as [string, number]] : [])));
	}

	async quantityTotals(ids: string[]): Promise<Map<string, string>> {
		if (ids.length === 0) return new Map();
		const totals = await this.onHand(ids);
		return new Map(ids.map((id) => [id, (totals.get(id) ?? 0).toFixed(3)]));
	}

	async warehousesHolding(id: string): Promise<string[]> {
		const rows = await this.database
			.selectDistinct({ warehouseId: stocks.warehouseId })
			.from(stocks)
			.where(and(eq(stocks.productId, id), gt(stocks.quantityOnHand, '0')));
		return rows.flatMap((row) => (row.warehouseId ? [row.warehouseId] : []));
	}

	async limitedToWarehouse(warehouseId: string): Promise<Array<Pick<TMaterialSelect, 'id' | 'code' | 'name'>>> {
		return this.database
			.select({ id: materials.id, code: materials.code, name: materials.name })
			.from(materials)
			.where(and(eq(materials.storageWarehouseId, warehouseId), isNull(materials.deletedAt)))
			.orderBy(asc(materials.code));
	}

	async paginate(query: TCatalogListQuery): Promise<TPaginationResult<TMaterialListRow>> {
		const totals = await this.onHand(undefined);
		const inWarehouse = query.warehouseId ? await this.onHand(undefined, query.warehouseId) : undefined;
		const stock = rangeFilter(totals, query.minStock, query.maxStock);
		const filters = [
			query.includeArchived ? undefined : isNull(materials.deletedAt),
			query.categoryId ? eq(materials.categoryId, query.categoryId) : undefined,
			query.storableIn
				? or(isNull(materials.storageWarehouseId), eq(materials.storageWarehouseId, query.storableIn))
				: undefined,
			query.status === 'inactive'
				? eq(materials.isActive, false)
				: query.status === 'active' || (query.status === undefined && query.activeOnly)
					? eq(materials.isActive, true)
					: undefined,
			query.minPrice === undefined ? undefined : gte(materials.sellingPrice, query.minPrice),
			query.maxPrice === undefined ? undefined : lte(materials.sellingPrice, query.maxPrice),
			!stock
				? undefined
				: stock.mode === 'notIn'
					? stock.ids.length > 0
						? notInArray(materials.id, stock.ids)
						: undefined
					: stock.ids.length > 0
						? inArray(materials.id, stock.ids)
						: sql`false`,
			inWarehouse ? (inWarehouse.size > 0 ? inArray(materials.id, [...inWarehouse.keys()]) : sql`false`) : undefined,
			query.search
				? or(
						ilike(materials.sku, `%${query.search}%`),
						ilike(materials.name, `%${query.search}%`),
						ilike(materials.brand, `%${query.search}%`),
					)
				: undefined,
		].filter(Boolean);
		const where = filters.length > 0 ? and(...filters) : undefined;
		const column =
			query.sortBy === 'code' ? materials.code : query.sortBy === 'price' ? materials.sellingPrice : materials.name;
		const direction = query.sortDir === 'desc' ? desc : asc;
		const [{ value: total }] = await this.database.select({ value: count() }).from(materials).where(where);
		const rows = await this.database
			.select({ model: materials, categoryName: materialCategories.name })
			.from(materials)
			.leftJoin(materialCategories, eq(materialCategories.id, materials.categoryId))
			.where(where)
			.orderBy(direction(column), asc(materials.name))
			.limit(query.limit)
			.offset((query.page - 1) * query.limit);
		return paginationResult(
			query,
			total,
			rows.map(({ model, categoryName }) => ({
				...model,
				categoryName: categoryName ?? null,
				quantityTotal: (totals.get(model.id) ?? 0).toFixed(3),
				quantityOnHand: inWarehouse ? (inWarehouse.get(model.id) ?? 0).toFixed(3) : null,
			})),
		);
	}

	async ranges(): Promise<TCatalogRanges> {
		const [{ maxPrice }] = await this.database
			.select({ maxPrice: max(materials.sellingPrice) })
			.from(materials)
			.where(isNull(materials.deletedAt));
		const totals = await this.onHand(undefined);
		return { maxSellingPrice: Number(maxPrice ?? 0), maxStock: Math.max(0, ...totals.values()) };
	}

	async findById(id: string): Promise<TMaterialSelect | null> {
		const [row] = await this.database
			.select()
			.from(materials)
			.where(and(eq(materials.id, id), isNull(materials.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async findByIds(ids: string[]): Promise<TMaterialSelect[]> {
		if (ids.length === 0) return [];
		return this.database.select().from(materials).where(inArray(materials.id, ids));
	}

	async findBySku(organizationId: string | null, sku: string): Promise<TMaterialSelect | null> {
		const [row] = await this.database
			.select()
			.from(materials)
			.where(
				and(
					isNull(materials.deletedAt),
					eq(materials.sku, sku),
					organizationId === null ? isNull(materials.organizationId) : eq(materials.organizationId, organizationId),
				),
			)
			.limit(1);
		return row ?? null;
	}

	async searchIds(search: string): Promise<string[]> {
		const rows = await this.database
			.select({ id: materials.id })
			.from(materials)
			.where(
				and(
					isNull(materials.deletedAt),
					or(ilike(materials.sku, `%${search}%`), ilike(materials.name, `%${search}%`)),
				),
			);
		return rows.map((row) => row.id);
	}

	async categoryUsable(categoryId: string): Promise<boolean> {
		const [row] = await this.database
			.select({ id: materialCategories.id })
			.from(materialCategories)
			.where(and(eq(materialCategories.id, categoryId), isNull(materialCategories.deletedAt), eq(materialCategories.isActive, true)))
			.limit(1);
		return row !== undefined;
	}

	async categoryNames(ids: string[]): Promise<Map<string, string>> {
		if (ids.length === 0) return new Map();
		const rows = await this.database
			.select({ id: materialCategories.id, name: materialCategories.name })
			.from(materialCategories)
			.where(inArray(materialCategories.id, ids));
		return new Map(rows.map((row) => [row.id, row.name]));
	}

	async create(data: TMaterialCreateData, code: string, tx?: TTx): Promise<TMaterialSelect> {
		const [row] = await (tx ?? this.database)
			.insert(materials)
			.values({ ...data, code, createdAt: new Date() } as never)
			.returning();
		return row as TMaterialSelect;
	}

	async update(id: string, data: TMaterialUpdateData): Promise<TMaterialSelect | null> {
		if (Object.keys(data).length === 0) return this.findById(id);
		const [row] = await this.database
			.update(materials)
			.set({ ...data, updatedAt: new Date() } as never)
			.where(and(eq(materials.id, id), isNull(materials.deletedAt)))
			.returning();
		return row ?? null;
	}

	async archive(id: string): Promise<TMaterialSelect | null> {
		const [row] = await this.database
			.update(materials)
			.set({ deletedAt: new Date() })
			.where(and(eq(materials.id, id), isNull(materials.deletedAt)))
			.returning();
		return row ?? null;
	}
}
