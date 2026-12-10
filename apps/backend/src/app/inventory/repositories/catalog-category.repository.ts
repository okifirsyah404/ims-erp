import { DRIZZLE_TOKEN } from '@di/provider';
import {
	componentCategories,
	componentModels,
	materialCategories,
	materials,
} from '@drizzle/schemas/inventory.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, ilike, isNull, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type {
	TCatalogCategoryCreateInput,
	TCatalogCategoryListQuery,
	TCatalogCategoryUpdateInput,
} from '../contracts/catalog-category.contract';
import type { ICatalogCategoryRepository, TCatalogCategory } from '../contracts/catalog-category.repository.interface';

/**
 * Shared Drizzle queries of the two category tables (BE-9-3).
 *
 * @remarks
 * `component_categories` and `material_categories` are declared with the same
 * columns (DB-8-3), so one implementation serves both; each subclass names its
 * table and counts the live items of its own catalog.
 */
abstract class CatalogCategoryRepository implements ICatalogCategoryRepository {
	protected abstract readonly table: typeof componentCategories;

	constructor(protected readonly database: BunSQLDatabase) {}

	abstract countLiveItems(id: string): Promise<number>;

	async paginate(query: TCatalogCategoryListQuery): Promise<TPaginationResult<TCatalogCategory>> {
		const t = this.table;
		const where = and(
			isNull(t.deletedAt),
			query.search ? ilike(t.name, `%${query.search}%`) : undefined,
			query.isActive === undefined ? undefined : eq(t.isActive, query.isActive),
		);
		const direction = query.sortDir === 'desc' ? desc : asc;
		const column = query.sortBy === 'name' ? t.name : query.sortBy === 'createdAt' ? t.createdAt : t.sortOrder;
		const [{ value: total }] = await this.database.select({ value: count() }).from(t).where(where);
		const rows = await this.database
			.select()
			.from(t)
			.where(where)
			.orderBy(direction(column), asc(t.name))
			.limit(query.limit)
			.offset((query.page - 1) * query.limit);
		return paginationResult(query, total, rows);
	}

	async findById(id: string): Promise<TCatalogCategory | null> {
		const [row] = await this.database
			.select()
			.from(this.table)
			.where(and(eq(this.table.id, id), isNull(this.table.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async findByName(name: string): Promise<TCatalogCategory | null> {
		const [row] = await this.database
			.select()
			.from(this.table)
			.where(and(sql`lower(${this.table.name}) = lower(${name})`, isNull(this.table.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async create(data: TCatalogCategoryCreateInput): Promise<TCatalogCategory> {
		const [row] = await this.database
			.insert(this.table)
			.values({ ...data, createdAt: new Date(), updatedAt: new Date() })
			.returning();
		return row;
	}

	async update(id: string, data: TCatalogCategoryUpdateInput): Promise<TCatalogCategory | null> {
		if (Object.keys(data).length === 0) return this.findById(id);
		const [row] = await this.database
			.update(this.table)
			.set({ ...data, updatedAt: new Date() })
			.where(and(eq(this.table.id, id), isNull(this.table.deletedAt)))
			.returning();
		return row ?? null;
	}

	async archive(id: string): Promise<TCatalogCategory | null> {
		const [row] = await this.database
			.update(this.table)
			.set({ deletedAt: new Date() })
			.where(and(eq(this.table.id, id), isNull(this.table.deletedAt)))
			.returning();
		return row ?? null;
	}
}

/** `inventory.component_categories`. */
@injectable()
export class ComponentCategoryRepository extends CatalogCategoryRepository {
	protected readonly table = componentCategories;

	constructor(@inject(DRIZZLE_TOKEN) database: BunSQLDatabase) {
		super(database);
	}

	async countLiveItems(id: string): Promise<number> {
		const [{ value }] = await this.database
			.select({ value: count() })
			.from(componentModels)
			.where(and(eq(componentModels.categoryId, id), isNull(componentModels.deletedAt)));
		return value;
	}
}

/** `inventory.material_categories`. */
@injectable()
export class MaterialCategoryRepository extends CatalogCategoryRepository {
	/**
	 * Same column set as `component_categories` (DB-8-3); only the table name
	 * differs, which the shared queries never read.
	 */
	protected readonly table = materialCategories as unknown as typeof componentCategories;

	constructor(@inject(DRIZZLE_TOKEN) database: BunSQLDatabase) {
		super(database);
	}

	async countLiveItems(id: string): Promise<number> {
		const [{ value }] = await this.database
			.select({ value: count() })
			.from(materials)
			.where(and(eq(materials.categoryId, id), isNull(materials.deletedAt)));
		return value;
	}
}
