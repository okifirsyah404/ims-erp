import { DRIZZLE_TOKEN } from '@di/provider';
import { pointSql, type TGeoPoint } from '@drizzle/datatypes/geo';
import {
	address,
	type TAddressInsert,
	type TAddressSelect,
} from '@drizzle/schemas/location.schema';
import type { TTx } from '@drizzle/types';
import { and, eq, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';

import type {
	IAddressRepository,
	TAddressCreateData,
	TAddressDistance,
	TAddressOwnerType,
	TAddressUpdateData,
} from '../contracts/address.repository.interface';

function numeric(value: number | null | undefined) {
	return value === null || value === undefined ? null : String(value);
}

function pointOf(latitude: number | null, longitude: number | null): SQL | null {
	return latitude === null || longitude === null
		? null
		: pointSql({ latitude, longitude });
}

/**
 * Drizzle implementation of {@link IAddressRepository}.
 *
 * @remarks
 * The PostGIS point is written from `latitude`/`longitude` in the same
 * statement, so the numeric mirror and the spatial column cannot disagree.
 * Every write accepts the caller's transaction (`TTx`).
 */
@injectable()
export class AddressRepository implements IAddressRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	async listByOwner(
		ownerType: TAddressOwnerType,
		ownerId: string,
		tx?: TTx,
	): Promise<TAddressSelect[]> {
		return (tx ?? this.database)
			.select()
			.from(address)
			.where(
				and(
					eq(address.ownerType, ownerType),
					eq(address.ownerId, ownerId),
					isNull(address.deletedAt),
				),
			)
			.orderBy(address.createdAt);
	}

	async findById(id: string, tx?: TTx): Promise<TAddressSelect | null> {
		const [row] = await (tx ?? this.database)
			.select()
			.from(address)
			.where(and(eq(address.id, id), isNull(address.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async create(
		data: TAddressCreateData,
		tx?: TTx,
	): Promise<TAddressSelect> {
		const latitude = data.latitude ?? null;
		const longitude = data.longitude ?? null;
		const now = new Date();
		const [row] = await (tx ?? this.database)
			.insert(address)
			.values({
				ownerType: data.ownerType,
				ownerId: data.ownerId,
				addressLine: data.addressLine,
				tags: data.tags ?? [],
				label: data.label ?? null,
				villageId: data.villageId ?? null,
				postalCode: data.postalCode ?? null,
				contactName: data.contactName ?? null,
				contactPhone: data.contactPhone ?? null,
				rt: data.rt ?? null,
				rw: data.rw ?? null,
				latitude: numeric(latitude),
				longitude: numeric(longitude),
				point: pointOf(latitude, longitude),
				createdAt: now,
				updatedAt: now,
			})
			.returning();
		return row!;
	}

	async update(
		id: string,
		data: TAddressUpdateData,
		tx?: TTx,
	): Promise<TAddressSelect | null> {
		const set: Partial<Omit<TAddressInsert, 'point'>> & { point?: SQL | null } =
			{ updatedAt: new Date() };

		if (data.addressLine !== undefined) set.addressLine = data.addressLine;
		if (data.tags !== undefined) set.tags = data.tags;
		if (data.label !== undefined) set.label = data.label;
		if (data.villageId !== undefined) set.villageId = data.villageId;
		if (data.postalCode !== undefined) set.postalCode = data.postalCode;
		if (data.contactName !== undefined) set.contactName = data.contactName;
		if (data.contactPhone !== undefined) set.contactPhone = data.contactPhone;
		if (data.rt !== undefined) set.rt = data.rt;
		if (data.rw !== undefined) set.rw = data.rw;

		if (data.latitude !== undefined || data.longitude !== undefined) {
			const latitude = data.latitude ?? null;
			const longitude = data.longitude ?? null;
			set.latitude = numeric(latitude);
			set.longitude = numeric(longitude);
			set.point = pointOf(latitude, longitude);
		}

		const [row] = await (tx ?? this.database)
			.update(address)
			.set(set)
			.where(and(eq(address.id, id), isNull(address.deletedAt)))
			.returning();
		return row ?? null;
	}

	async softDelete(id: string, tx?: TTx): Promise<boolean> {
		const [row] = await (tx ?? this.database)
			.update(address)
			.set({ deletedAt: new Date(), updatedAt: new Date() })
			.where(and(eq(address.id, id), isNull(address.deletedAt)))
			.returning({ id: address.id });
		return Boolean(row);
	}

	async clearDefault(
		ownerType: TAddressOwnerType,
		ownerId: string,
		exceptId: string | null,
		tx?: TTx,
	): Promise<void> {
		await (tx ?? this.database)
			.update(address)
			.set({
				tags: sql`array_remove(${address.tags}, 'default')`,
				updatedAt: new Date(),
			})
			.where(
				and(
					eq(address.ownerType, ownerType),
					eq(address.ownerId, ownerId),
					sql`'default' = ANY(${address.tags})`,
					isNull(address.deletedAt),
					exceptId ? ne(address.id, exceptId) : undefined,
				),
			);
	}

	async measureDistances(
		addressIds: string[],
		point: TGeoPoint,
	): Promise<TAddressDistance[]> {
		if (addressIds.length === 0) return [];
		const sqlPoint = pointSql(point);
		const rows = await this.database
			.select({
				addressId: address.id,
				distanceMeters: sql<number>`ST_Distance(${address.point}::geography, (${sqlPoint})::geography)`.mapWith(
					Number,
				),
			})
			.from(address)
			.where(
				and(
					inArray(address.id, addressIds),
					isNull(address.deletedAt),
					sql`${address.point} IS NOT NULL`,
				),
			);
		const byId = new Map(rows.map((row) => [row.addressId, row.distanceMeters]));
		return addressIds.map((addressId) => ({
			addressId,
			distanceMeters: byId.get(addressId) ?? null,
		}));
	}
}
