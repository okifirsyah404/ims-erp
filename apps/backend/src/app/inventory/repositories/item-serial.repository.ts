import type { TTx } from '@drizzle/types';
import { DRIZZLE_TOKEN } from '@di/provider';
import {
	type TItemSerialSelect,
	itemSerials,
	type SerialStatus,
} from '@drizzle/schemas/inventory.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { orderByColumns } from '@utils/sort-order.util';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { inject, injectable } from 'tsyringe';
import type {
	IItemSerialRepository,
	TUnitCreateData,
	TUnitPaginationRequest,
} from '../contracts/item-serial.repository.interface';

/**
 * Drizzle implementation of {@link IItemSerialRepository}.
 *
 * @remarks
 * The provisional-serial replacement is the one place a `serial_number` may
 * change. The guard is expressed as a `WHERE` predicate rather than a read
 * followed by a write, so two concurrent replacements cannot both succeed.
 */
@injectable()
export class ItemSerialRepository implements IItemSerialRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	/** Fetches one filtered page of units. */
	async paginate(
		request: TUnitPaginationRequest,
	): Promise<TPaginationResult<TItemSerialSelect>> {
		const { page, limit, productId, status, warehouseId } = request;

		const filters = [
			isNull(itemSerials.deletedAt),
			productId ? eq(itemSerials.productId, productId) : undefined,
			status ? eq(itemSerials.status, status) : undefined,
			warehouseId
				? eq(itemSerials.warehouseId, warehouseId)
				: undefined,
		].filter(Boolean);

		const where = and(...filters);

		const [{ value: total }] = await this.database
			.select({ value: count() })
			.from(itemSerials)
			.where(where);

		const data = await this.database
			.select()
			.from(itemSerials)
			.where(where)
			.orderBy(
				...orderByColumns(
					{
						serialNumber: itemSerials.serialNumber,
						status: itemSerials.status,
						acquiredOn: itemSerials.acquiredOn,
						warrantyExpiresOn: itemSerials.warrantyExpiresOn,
						createdAt: itemSerials.createdAt,
					},
					itemSerials.id,
					request.sort ?? 'serialNumber',
					request.order ?? 'asc',
				),
			)
			.limit(limit)
			.offset((page - 1) * limit);

		return paginationResult({ page, limit }, total, data);
	}

	/** Fetches one alive unit by id. */
	async findById(id: string): Promise<TItemSerialSelect | null> {
		const [row] = await this.database
			.select()
			.from(itemSerials)
			.where(
				and(eq(itemSerials.id, id), isNull(itemSerials.deletedAt)),
			)
			.limit(1);
		return row ?? null;
	}

	/** Fetches one alive unit by tenant + serial number. */
	async findBySerial(
		organizationId: string | null,
		serialNumber: string,
	): Promise<TItemSerialSelect | null> {
		const [row] = await this.database
			.select()
			.from(itemSerials)
			.where(
				and(
					isNull(itemSerials.deletedAt),
					eq(itemSerials.serialNumber, serialNumber),
					organizationId === null
						? isNull(itemSerials.organizationId)
						: eq(itemSerials.organizationId, organizationId),
				),
			)
			.limit(1);
		return row ?? null;
	}

	/** Fetches one alive unit by serial number in any scope, newest first (B-30). */
	async findAnyBySerial(serialNumber: string): Promise<TItemSerialSelect | null> {
		const [row] = await this.database
			.select()
			.from(itemSerials)
			.where(and(isNull(itemSerials.deletedAt), eq(itemSerials.serialNumber, serialNumber)))
			.orderBy(desc(itemSerials.createdAt))
			.limit(1);
		return row ?? null;
	}

	/** Inserts a unit. */
	async create(
		data: TUnitCreateData,
		tx?: TTx,
	): Promise<TItemSerialSelect> {
		const [row] = await (tx ?? this.database)
			.insert(itemSerials)
			// `created_at` is NOT NULL without a database default (like items).
			.values({ ...data, createdAt: new Date() } as never)
			.returning();
		return row;
	}

	/**
	 * Replaces a provisional serial with the real one, exactly once.
	 *
	 * @remarks
	 * The `is_provisional_serial = true AND status = 'pre_order'` predicate is
	 * part of the `UPDATE`, so the guard is atomic: a second concurrent call
	 * matches no row and returns `null` instead of overwriting.
	 */
	async replaceProvisionalSerial(
		id: string,
		serialNumber: string,
	): Promise<TItemSerialSelect | null> {
		const [row] = await this.database
			.update(itemSerials)
			.set({ serialNumber, isProvisionalSerial: false })
			.where(
				and(
					eq(itemSerials.id, id),
					isNull(itemSerials.deletedAt),
					eq(itemSerials.isProvisionalSerial, true),
					eq(itemSerials.status, 'pre_order'),
				),
			)
			.returning();
		return row ?? null;
	}

	/** Applies a status transition. */
	async updateStatus(
		id: string,
		status: TItemSerialSelect['status'],
	): Promise<TItemSerialSelect | null> {		const [row] = await this.database
			.update(itemSerials)
			.set({ status })
			.where(
				and(eq(itemSerials.id, id), isNull(itemSerials.deletedAt)),
			)
			.returning();
		return row ?? null;
	}

	async listInStockSerials(productId: string, warehouseId: string): Promise<string[]> {
		const rows = await this.database
			.select({ serialNumber: itemSerials.serialNumber })
			.from(itemSerials)
			.where(
				and(
					eq(itemSerials.productId, productId),
					eq(itemSerials.warehouseId, warehouseId),
					eq(itemSerials.status, 'in_stock'),
					isNull(itemSerials.deletedAt),
				),
			)
			.orderBy(asc(itemSerials.serialNumber));
		return rows.map((row) => row.serialNumber);
	}

	async sell(
		productId: string,
		serialNumbers: readonly string[],
		data: { warehouseId: string; customerId: string | null; movementId: string | null; warrantyExpiresOn?: string | null },
		tx: TTx,
	): Promise<string[]> {
		if (serialNumbers.length === 0) return [];
		const rows = await tx
			.update(itemSerials)
			.set({
				status: 'sold',
				warehouseId: null,
				binId: null,
				customerId: data.customerId,
				movementId: data.movementId,
				// B-30: a sale without a project freezes the customer warranty end;
				// otherwise the unit keeps whatever was typed on it.
				...(data.warrantyExpiresOn ? { warrantyExpiresOn: data.warrantyExpiresOn } : {}),
			})
			.where(
				and(
					eq(itemSerials.productId, productId),
					inArray(itemSerials.serialNumber, [...serialNumbers]),
					eq(itemSerials.warehouseId, data.warehouseId),
					eq(itemSerials.status, 'in_stock'),
					isNull(itemSerials.deletedAt),
				),
			)
			.returning({ serialNumber: itemSerials.serialNumber });
		return rows.map((row) => row.serialNumber);
	}

	async issue(
		productId: string,
		serialNumbers: readonly string[],
		data: { warehouseId: string; movementId: string | null },
		tx: TTx,
	): Promise<string[]> {
		if (serialNumbers.length === 0) return [];
		const rows = await tx
			.update(itemSerials)
			.set({ status: 'issued', warehouseId: null, binId: null, movementId: data.movementId })
			.where(
				and(
					eq(itemSerials.productId, productId),
					inArray(itemSerials.serialNumber, [...serialNumbers]),
					eq(itemSerials.warehouseId, data.warehouseId),
					eq(itemSerials.status, 'in_stock'),
					isNull(itemSerials.deletedAt),
				),
			)
			.returning({ serialNumber: itemSerials.serialNumber });
		return rows.map((row) => row.serialNumber);
	}

	async receiveIssued(
		productId: string,
		serialNumbers: readonly string[],
		data: { warehouseId: string; binId: string | null; movementId: string | null },
		tx: TTx,
	): Promise<string[]> {
		if (serialNumbers.length === 0) return [];
		const rows = await tx
			.update(itemSerials)
			.set({ status: 'in_stock', warehouseId: data.warehouseId, binId: data.binId, movementId: data.movementId })
			.where(
				and(
					eq(itemSerials.productId, productId),
					inArray(itemSerials.serialNumber, [...serialNumbers]),
					eq(itemSerials.status, 'issued'),
					isNull(itemSerials.deletedAt),
				),
			)
			.returning({ serialNumber: itemSerials.serialNumber });
		return rows.map((row) => row.serialNumber);
	}

	async listSerialsInStatuses(productId: string, warehouseId: string, statuses: readonly SerialStatus[]): Promise<string[]> {
		const rows = await this.database
			.select({ serialNumber: itemSerials.serialNumber })
			.from(itemSerials)
			.where(
				and(
					eq(itemSerials.productId, productId),
					eq(itemSerials.warehouseId, warehouseId),
					inArray(itemSerials.status, [...statuses]),
					isNull(itemSerials.deletedAt),
				),
			)
			.orderBy(asc(itemSerials.serialNumber));
		return rows.map((row) => row.serialNumber);
	}

	async receiveFromCustomer(
		productId: string,
		serialNumbers: readonly string[],
		data: { warehouseId: string; binId: string | null; status: 'in_stock' | 'damaged'; movementId: string | null },
		tx: TTx,
	): Promise<string[]> {
		if (serialNumbers.length === 0) return [];
		const rows = await tx
			.update(itemSerials)
			.set({
				status: data.status,
				warehouseId: data.warehouseId,
				binId: data.binId,
				customerId: null,
				movementId: data.movementId,
			})
			.where(
				and(
					eq(itemSerials.productId, productId),
					inArray(itemSerials.serialNumber, [...serialNumbers]),
					eq(itemSerials.status, 'sold'),
					isNull(itemSerials.deletedAt),
				),
			)
			.returning({ serialNumber: itemSerials.serialNumber });
		return rows.map((row) => row.serialNumber);
	}

	async returnToSupplier(
		productId: string,
		serialNumbers: readonly string[],
		data: { warehouseId: string; movementId: string | null },
		tx: TTx,
	): Promise<string[]> {
		if (serialNumbers.length === 0) return [];
		const rows = await tx
			.update(itemSerials)
			.set({ status: 'returned', warehouseId: null, binId: null, movementId: data.movementId })
			.where(
				and(
					eq(itemSerials.productId, productId),
					inArray(itemSerials.serialNumber, [...serialNumbers]),
					eq(itemSerials.warehouseId, data.warehouseId),
					inArray(itemSerials.status, ['in_stock', 'damaged']),
					isNull(itemSerials.deletedAt),
				),
			)
			.returning({ serialNumber: itemSerials.serialNumber });
		return rows.map((row) => row.serialNumber);
	}

	/**
	 * Live serialized units currently held in a warehouse (ADR-0026).
	 *
	 * @remarks
	 * Guards `warehouse` archive: soft-deleting a warehouse that still points
	 * at live units would leave those units referencing a dead row. The unit
	 * rows are this module's, so the count stays here and `warehouse` reads it
	 * through `ExportedInventoryService`.
	 */
	async countLiveUnits(warehouseId: string): Promise<number> {
		const [{ value }] = await this.database
			.select({ value: count() })
			.from(itemSerials)
			.where(
				and(
					isNull(itemSerials.deletedAt),
					eq(itemSerials.warehouseId, warehouseId),
				),
			);
		return value;
	}

	/**
	 * Live serialized units per warehouse, grouped by product id (ADR-0026).
	 *
	 * @remarks
	 * The kinds are the `product` module's vocabulary, so this query groups by
	 * product and the caller sums per kind through `ExportedProductService`.
	 *
	 * @param warehouseIds - The warehouses on the current page
	 */
	async countByWarehouse(
		warehouseIds: string[],
	): Promise<Array<{ warehouseId: string | null; productId: string; value: number }>> {
		if (warehouseIds.length === 0) return [];
		const rows = await this.database
			.select({
				warehouseId: itemSerials.warehouseId,
				productId: itemSerials.productId,
				value: count(),
			})
			.from(itemSerials)
			.where(
				and(
					isNull(itemSerials.deletedAt),
					inArray(itemSerials.warehouseId, warehouseIds),
				),
			)
			.groupBy(itemSerials.warehouseId, itemSerials.productId);
		return rows.flatMap((row) =>
			row.productId ? [{ ...row, productId: row.productId }] : [],
		);
	}

	/** Live serialized units of one product (archive guard). */
	async countLiveUnitsByProduct(productId: string): Promise<number> {
		const [{ value }] = await this.database
			.select({ value: count() })
			.from(itemSerials)
			.where(
				and(
					eq(itemSerials.productId, productId),
					isNull(itemSerials.deletedAt),
					sql`status <> 'lost'`,
				),
			);
		return value;
	}
}
