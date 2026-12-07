import type { TTx } from '@drizzle/types';
import { DRIZZLE_TOKEN } from '@di/provider';
import { installedComponents, type TInstalledComponentSelect } from '@drizzle/schemas/product.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { TInstalledComponentListQuery } from '../contracts/installed-component.contract';
import type {
	IInstalledComponentRepository,
	TInstallCreateData,
	TInstallRemoveData,
} from '../contracts/installed-component.repository.interface';

/** Drizzle implementation of {@link IInstalledComponentRepository}. */
@injectable()
export class InstalledComponentRepository implements IInstalledComponentRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	async paginate(
		productUnitId: string,
		query: TInstalledComponentListQuery,
		componentUnitIds?: string[],
	): Promise<TPaginationResult<TInstalledComponentSelect>> {
		if (componentUnitIds && componentUnitIds.length === 0) return paginationResult(query, 0, []);
		const where = and(
			eq(installedComponents.productUnitId, productUnitId),
			isNull(installedComponents.deletedAt),
			query.includeRemoved ? undefined : isNull(installedComponents.removedAt),
			componentUnitIds ? inArray(installedComponents.componentUnitId, componentUnitIds) : undefined,
		);
		const column = query.sortBy === 'removedAt' ? installedComponents.removedAt : installedComponents.installedAt;
		const direction = query.sortDir === 'asc' ? asc : desc;
		const [{ value: total }] = await this.database.select({ value: count() }).from(installedComponents).where(where);
		const rows = await this.database
			.select()
			.from(installedComponents)
			.where(where)
			.orderBy(direction(column), desc(installedComponents.id))
			.limit(query.limit)
			.offset((query.page - 1) * query.limit);
		return paginationResult(query, total, rows);
	}

	async findById(installId: string): Promise<TInstalledComponentSelect | null> {
		const [row] = await this.database
			.select()
			.from(installedComponents)
			.where(and(eq(installedComponents.id, installId), isNull(installedComponents.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async currentOfComponentUnits(componentUnitIds: string[]): Promise<TInstalledComponentSelect[]> {
		if (componentUnitIds.length === 0) return [];
		return this.database
			.select()
			.from(installedComponents)
			.where(
				and(
					inArray(installedComponents.componentUnitId, componentUnitIds),
					isNull(installedComponents.removedAt),
					isNull(installedComponents.deletedAt),
				),
			);
	}

	async listOfComponentUnit(componentUnitId: string): Promise<TInstalledComponentSelect[]> {
		return this.database
			.select()
			.from(installedComponents)
			.where(and(eq(installedComponents.componentUnitId, componentUnitId), isNull(installedComponents.deletedAt)))
			.orderBy(desc(installedComponents.installedAt), desc(installedComponents.id));
	}

	async create(data: TInstallCreateData, tx?: TTx): Promise<TInstalledComponentSelect> {
		const now = new Date();
		const [row] = await (tx ?? this.database)
			.insert(installedComponents)
			.values({ ...data, installedAt: now, createdAt: now, updatedAt: now })
			.returning();
		return row as TInstalledComponentSelect;
	}

	async markRemoved(installId: string, data: TInstallRemoveData, tx?: TTx): Promise<TInstalledComponentSelect | null> {
		const now = new Date();
		const [row] = await (tx ?? this.database)
			.update(installedComponents)
			.set({
				removedAt: now,
				removalReason: data.removalReason,
				removedByUserId: data.removedByUserId,
				// A removal note is appended to the install note, never replacing it.
				notes: data.notes
					? sql`CASE WHEN ${installedComponents.notes} IS NULL THEN ${data.notes} ELSE ${installedComponents.notes} || chr(10) || ${data.notes} END`
					: undefined,
				updatedAt: now,
			})
			.where(
				and(
					eq(installedComponents.id, installId),
					isNull(installedComponents.removedAt),
					isNull(installedComponents.deletedAt),
				),
			)
			.returning();
		return (row as TInstalledComponentSelect | undefined) ?? null;
	}
}
