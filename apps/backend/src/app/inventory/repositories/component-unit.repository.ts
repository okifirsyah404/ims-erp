import type { TTx } from '@drizzle/types';
import { DRIZZLE_TOKEN } from '@di/provider';
import { componentModels, componentUnits, type TComponentUnitSelect } from '@drizzle/schemas/inventory.schema';
import type { TPaginationResult } from '@ims-erp/common';
import type { TUnitListQuery } from '@shared/units/unit.contract';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or } from 'drizzle-orm';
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
