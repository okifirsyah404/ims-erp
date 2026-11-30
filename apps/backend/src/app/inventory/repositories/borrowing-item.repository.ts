import { DRIZZLE_TOKEN } from '@di/provider';
import {
	borrowingItems,
	borrowingRequests,
	borrowings,
	items,
	type TBorrowingItemInsert,
	type TBorrowingItemSelect,
} from '@drizzle/schemas/inventory.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import {
	and,
	asc,
	count,
	eq,
	ilike,
	isNotNull,
	isNull,
	lt,
	notExists,
	or,
} from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type {
	IBorrowingItemRepository,
	TBorrowableUnitPaginationRequest,
	TBorrowableUnitRow,
	TDueBorrowingItem,
} from '../contracts/borrowing.repository.interface';

/**
 * Drizzle implementation of {@link IBorrowingItemRepository}.
 *
 * @remarks
 * Items carry no `organization_id` of their own beyond the copy the service
 * writes; reads are scoped through the request or the borrowing, never by `id`
 * alone.
 */
@injectable()
export class BorrowingItemRepository implements IBorrowingItemRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	listByRequest(requestId: string): Promise<TBorrowingItemSelect[]> {
		return this.database
			.select()
			.from(borrowingItems)
			.where(
				and(eq(borrowingItems.borrowingRequestId, requestId), isNull(borrowingItems.deletedAt)),
			)
			.orderBy(asc(borrowingItems.createdAt), asc(borrowingItems.id));
	}

	listByBorrowing(borrowingId: string): Promise<TBorrowingItemSelect[]> {
		return this.database
			.select()
			.from(borrowingItems)
			.where(and(eq(borrowingItems.borrowingId, borrowingId), isNull(borrowingItems.deletedAt)))
			.orderBy(asc(borrowingItems.createdAt), asc(borrowingItems.id));
	}

	async findInBorrowing(id: string, borrowingId: string): Promise<TBorrowingItemSelect | null> {
		const [row] = await this.database
			.select()
			.from(borrowingItems)
			.where(
				and(
					eq(borrowingItems.id, id),
					eq(borrowingItems.borrowingId, borrowingId),
					isNull(borrowingItems.deletedAt),
				),
			);
		return row ?? null;
	}

	async createMany(
		rows: readonly TBorrowingItemInsert[],
		tx?: TTx,
	): Promise<TBorrowingItemSelect[]> {
		if (rows.length === 0) return [];
		return (tx ?? this.database).insert(borrowingItems).values([...rows]).returning();
	}

	async update(
		id: string,
		data: Partial<TBorrowingItemInsert>,
		tx?: TTx,
	): Promise<TBorrowingItemSelect | null> {
		const [row] = await (tx ?? this.database)
			.update(borrowingItems)
			.set({ ...data, updatedAt: new Date() })
			.where(and(eq(borrowingItems.id, id), isNull(borrowingItems.deletedAt)))
			.returning();
		return row ?? null;
	}

	async findOpenForItem(itemId: string, tx?: TTx): Promise<{ issuedAt: Date | null } | null> {
		const [row] = await (tx ?? this.database)
			.select({ issuedAt: borrowingItems.issuedAt })
			.from(borrowingItems)
			.innerJoin(borrowings, eq(borrowingItems.borrowingId, borrowings.id))
			.where(
				and(
					eq(borrowingItems.itemId, itemId),
					isNotNull(borrowingItems.issuedAt),
					isNull(borrowingItems.returnedAt),
					isNull(borrowingItems.markedLostAt),
					isNull(borrowingItems.deletedAt),
					isNull(borrowings.deletedAt),
				),
			)
			.limit(1);
		return row ?? null;
	}

	/**
	 * `marked_late_at IS NULL` is part of the read **and** of {@link markLate}'s
	 * update, so two sweeps racing produce one event.
	 */
	async findDue(now: Date, limit: number): Promise<TDueBorrowingItem[]> {
		const rows = await this.database
			.select({
				item: borrowingItems,
				borrowingId: borrowings.id,
				organizationId: borrowings.organizationId,
			})
			.from(borrowingItems)
			.innerJoin(borrowings, eq(borrowingItems.borrowingId, borrowings.id))
			.where(
				and(
					isNull(borrowingItems.deletedAt),
					isNull(borrowings.deletedAt),
					isNull(borrowingItems.returnedAt),
					isNull(borrowingItems.markedLateAt),
					isNull(borrowingItems.markedLostAt),
					isNotNull(borrowingItems.issuedAt),
					isNotNull(borrowingItems.dueAt),
					lt(borrowingItems.dueAt, now),
				),
			)
			.orderBy(asc(borrowingItems.dueAt))
			.limit(limit);
		return rows;
	}

	async markLate(id: string, at: Date): Promise<TBorrowingItemSelect | null> {
		const [row] = await this.database
			.update(borrowingItems)
			.set({ markedLateAt: at, updatedAt: at })
			.where(
				and(
					eq(borrowingItems.id, id),
					isNull(borrowingItems.markedLateAt),
					isNull(borrowingItems.returnedAt),
					isNull(borrowingItems.markedLostAt),
				),
			)
			.returning();
		return row ?? null;
	}

	/**
	 * @remarks
	 * The select list is explicit on purpose: value columns of `items` never
	 * leave this query, whatever the table grows. The organization rule matches
	 * `BorrowingRequestService.resolveItems` (own or organization-less), so the
	 * list never offers a unit that create would refuse, nor hides one it accepts.
	 * A unit on an `approved` request keeps `status = 'ready'` until issue, hence
	 * the `NOT EXISTS`; `borrowing_id IS NULL` lets a unit come back once the
	 * request was issued and the unit returned.
	 */
	async paginateBorrowableUnits(
		request: TBorrowableUnitPaginationRequest,
	): Promise<TPaginationResult<TBorrowableUnitRow>> {
		const { page, limit, organizationId, search } = request;
		const reserved = this.database
			.select({ id: borrowingItems.id })
			.from(borrowingItems)
			.innerJoin(
				borrowingRequests,
				eq(borrowingItems.borrowingRequestId, borrowingRequests.id),
			)
			.where(
				and(
					eq(borrowingItems.itemId, items.id),
					isNull(borrowingItems.borrowingId),
					isNull(borrowingItems.deletedAt),
					eq(borrowingRequests.status, 'approved'),
					isNull(borrowingRequests.deletedAt),
				),
			);
		const where = and(
			or(eq(items.organizationId, organizationId), isNull(items.organizationId)),
			isNull(items.deletedAt),
			eq(items.status, 'ready'),
			isNotNull(items.warehouseId),
			notExists(reserved),
			search
				? or(
						ilike(items.code, `%${search}%`),
						ilike(items.name, `%${search}%`),
						ilike(items.serialNumber, `%${search}%`),
					)
				: undefined,
		);

		const [{ value: total }] = await this.database
			.select({ value: count() })
			.from(items)
			.where(where);
		const data = await this.database
			.select({
				id: items.id,
				code: items.code,
				name: items.name,
				serialNumber: items.serialNumber,
				warehouseId: items.warehouseId,
				storageId: items.storageId,
				locationDescription: items.locationDescription,
			})
			.from(items)
			.where(where)
			.orderBy(asc(items.code))
			.limit(limit)
			.offset((page - 1) * limit);

		return paginationResult({ page, limit }, total, data);
	}
}
