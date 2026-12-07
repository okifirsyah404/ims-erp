import type { TTx } from '@drizzle/types';
import { DRIZZLE_TOKEN } from '@di/provider';
import { componentModels, componentUnits, type TComponentUnitSelect } from '@drizzle/schemas/inventory.schema';
import type { TPaginationResult } from '@ims-erp/common';
import type { TUnitListQuery } from '@shared/units/unit.contract';
import type { TNewUnit, TUnitBalance, TUnitBalanceFilter, TUnitMove, TUnitRef } from '@shared/units/unit-move';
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

	/** ERP-0295: live units stored in a warehouse (warehouse archive guard). */
	async countInWarehouse(warehouseId: string): Promise<number> {
		const [{ value }] = await this.database
			.select({ value: count() })
			.from(componentUnits)
			.where(and(eq(componentUnits.storageWarehouseId, warehouseId), isNull(componentUnits.deletedAt)));
		return value;
	}

	/** ERP-0295: live units stored in each of these warehouses (warehouse kind counts). */
	async countByWarehouses(warehouseIds: string[]): Promise<Array<{ warehouseId: string; value: number }>> {
		if (warehouseIds.length === 0) return [];
		const rows = await this.database
			.select({ warehouseId: componentUnits.storageWarehouseId, value: count() })
			.from(componentUnits)
			.where(and(inArray(componentUnits.storageWarehouseId, warehouseIds), isNull(componentUnits.deletedAt)))
			.groupBy(componentUnits.storageWarehouseId);
		return rows.flatMap((row) => (row.warehouseId ? [{ warehouseId: row.warehouseId, value: row.value }] : []));
	}

	/** ERP-0295: stock per model, warehouse and storage, counted from the units on hand. */
	async unitBalances(filter: TUnitBalanceFilter): Promise<TUnitBalance[]> {
		if (filter.modelIds && filter.modelIds.length === 0) return [];
		const rows = await this.database
			.select({
				modelId: componentUnits.componentModelId,
				warehouseId: componentUnits.storageWarehouseId,
				binId: componentUnits.binId,
				onHand: count(),
				damaged: sql<string>`count(*) filter (where ${componentUnits.status} = 'damaged')`,
				totalValue: sql<string>`coalesce(sum(${componentUnits.unitCost}), 0)`,
				createdAt: sql<string>`min(${componentUnits.createdAt})`,
				updatedAt: sql<string>`max(coalesce(${componentUnits.updatedAt}, ${componentUnits.createdAt}))`,
			})
			.from(componentUnits)
			.where(
				and(
					inArray(componentUnits.status, ['in_stock', 'damaged']),
					isNull(componentUnits.deletedAt),
					filter.warehouseId ? eq(componentUnits.storageWarehouseId, filter.warehouseId) : undefined,
					filter.binId ? eq(componentUnits.binId, filter.binId) : undefined,
					filter.modelIds ? inArray(componentUnits.componentModelId, filter.modelIds) : undefined,
				),
			)
			.groupBy(componentUnits.componentModelId, componentUnits.storageWarehouseId, componentUnits.binId);
		return rows.flatMap((row) =>
			row.warehouseId
				? [
						{
							modelId: row.modelId,
							warehouseId: row.warehouseId,
							binId: row.binId,
							onHand: Number(row.onHand),
							damaged: Number(row.damaged),
							totalValue: Number(row.totalValue),
							createdAt: new Date(Number(row.createdAt)),
							updatedAt: new Date(Number(row.updatedAt)),
						},
					]
				: [],
		);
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
