import type { TGeoPoint } from '@drizzle/datatypes/geo';
import {
	ADDRESS_OWNER_TYPES,
	type TAddressSelect,
} from '@drizzle/schemas/location.schema';
import type { TTx } from '@drizzle/types';import { inTransaction, type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { inject, injectable } from 'tsyringe';

import {
	ADDRESS_REPOSITORY_TOKEN,
	VILLAGE_REPOSITORY_TOKEN,
} from '../constants/di';
import type {
	IAddressRepository,
	TAddressCreateData,
	TAddressDistance,
	TAddressOwnerType,
	TAddressUpdateData,
	TAddressView,
} from '../contracts/address.repository.interface';
import type { IVillageRepository } from '../contracts/village.repository.interface';
import {
	AddressCoordinatesError,
	AddressNotFoundError,
	AddressOwnerInvalidError,
	AddressTagInvalidError,
	AddressValidationError,
} from '../errors/address.errors';

/** Canonical, lower-case tag vocabulary (DB-2-1). */
const CANONICAL_TAGS = new Set([
	'default',
	'home',
	'office',
	'billing',
	'shipping',
	'service',
	'site',
	'warehouse',
	'company',
]);

const OWNER_TYPES = new Set<string>(ADDRESS_OWNER_TYPES);

/**
 * Application service for the one polymorphic address table.
 *
 * @remarks
 * Owning modules keep their own HTTP routes and permission checks; they call
 * this service after validating that the owner exists and belongs to the
 * caller. The service validates coordinates, normalizes tags, writes the
 * PostGIS point with the numeric mirror, keeps at most one `default` per owner
 * and resolves the village path. No HTTP route lives here.
 */
@injectable()
export class AddressService {
	constructor(
		@inject(ADDRESS_REPOSITORY_TOKEN)
		private readonly addresses: IAddressRepository,
		@inject(VILLAGE_REPOSITORY_TOKEN)
		private readonly villages: IVillageRepository,
		/** Optional so unit tests may build the service by hand. */
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
	) {}

	/**
	 * Lists the live addresses of one owner.
	 *
	 * @throws AddressOwnerInvalidError when the owner kind is unknown
	 */
	async listByOwner(
		ownerType: TAddressOwnerType,
		ownerId: string,
		tx?: TTx,
	): Promise<TAddressView[]> {
		this.assertOwnerType(ownerType);
		const rows = await this.addresses.listByOwner(ownerType, ownerId, tx);
		return this.toViews(rows);
	}

	/** Reads one live address, or `null` when it is absent. */
	async get(addressId: string): Promise<TAddressView | null> {
		const row = await this.addresses.findById(addressId);
		if (!row) return null;
		const [view] = await this.toViews([row]);
		return view ?? null;
	}

	/**
	 * Creates one address.
	 *
	 * @param tx - The owning module's transaction, when the address must commit
	 *   with its owner row
	 */
	async create(
		input: TAddressCreateData,
		tx?: TTx,
	): Promise<TAddressView> {
		this.assertOwnerType(input.ownerType);
		const addressLine = this.requireAddressLine(input.addressLine);
		const tags = this.normalizeTags(input.tags ?? []);
		const coordinates = this.coordinates(input.latitude, input.longitude);
		if (input.villageId) await this.assertVillage(input.villageId);

		const work = async (handle?: TTx) => {
			if (tags.includes('default')) {
				await this.addresses.clearDefault(
					input.ownerType,
					input.ownerId,
					null,
					handle,
				);
			}
			const row = await this.addresses.create(
				{
					...input,
					addressLine,
					tags,
					...coordinates,
				},
				handle,
			);
			const [view] = await this.toViews([row]);
			return view!;
		};

		return tx ? work(tx) : inTransaction(this.transactions, work);
	}

	/**
	 * Updates one address. Coordinates are an all-or-nothing pair: sending one
	 * without the other clears both.
	 */
	async update(
		addressId: string,
		patch: TAddressUpdateData,
		tx?: TTx,
	): Promise<TAddressView> {
		const existing = await this.addresses.findById(addressId);
		if (!existing) throw new AddressNotFoundError(addressId);

		const tags =
			patch.tags === undefined
				? existing.tags
				: this.normalizeTags(patch.tags);
		const addressLine =
			patch.addressLine === undefined
				? undefined
				: this.requireAddressLine(patch.addressLine);
		if (patch.villageId) await this.assertVillage(patch.villageId);

		const coordinates =
			patch.latitude !== undefined || patch.longitude !== undefined
				? this.coordinates(patch.latitude ?? null, patch.longitude ?? null)
				: {};

		const work = async (handle?: TTx) => {
			if (tags.includes('default')) {
				await this.addresses.clearDefault(
					existing.ownerType as TAddressOwnerType,
					existing.ownerId,
					addressId,
					handle,
				);
			}
			const row = await this.addresses.update(
				addressId,
				{
					...patch,
					tags: patch.tags === undefined ? undefined : tags,
					addressLine,
					...coordinates,
				},
				handle,
			);
			if (!row) throw new AddressNotFoundError(addressId);
			const [view] = await this.toViews([row]);
			return view!;
		};

		return tx ? work(tx) : inTransaction(this.transactions, work);
	}

	/** Soft-deletes one address. Idempotent: `false` when it was already gone. */
	async softDelete(addressId: string, tx?: TTx): Promise<boolean> {
		return this.addresses.softDelete(addressId, tx);
	}

	/**
	 * Marks one address as its owner's default and clears the previous default.
	 */
	async setDefault(
		ownerType: TAddressOwnerType,
		ownerId: string,
		addressId: string,
		tx?: TTx,
	): Promise<TAddressView> {
		const existing = await this.addresses.findById(addressId);
		if (
			!existing ||
			existing.ownerType !== ownerType ||
			existing.ownerId !== ownerId
		) {
			throw new AddressNotFoundError(addressId);
		}
		const tags = this.normalizeTags([...existing.tags, 'default']);

		const work = async (handle?: TTx) => {
			await this.addresses.clearDefault(ownerType, ownerId, addressId, handle);
			const row = await this.addresses.update(
				addressId,
				{ tags },
				handle,
			);
			if (!row) throw new AddressNotFoundError(addressId);
			const [view] = await this.toViews([row]);
			return view!;
		};

		return tx ? work(tx) : inTransaction(this.transactions, work);
	}

	/**
	 * Creates or updates the owner's single default address.
	 *
	 * @remarks
	 * Used by modules that keep exactly one address per record (employee
	 * residence, company letterhead). `tags` are merged with `default`; an
	 * empty `addressLine` removes the address.
	 */
	async upsertDefault(
		ownerType: TAddressOwnerType,
		ownerId: string,
		data: {
			addressLine: string;
			tags?: string[];
			label?: string | null;
			villageId?: string | null;
			postalCode?: string | null;
			contactName?: string | null;
			contactPhone?: string | null;
			rt?: string | null;
			rw?: string | null;
			latitude?: number | null;
			longitude?: number | null;
		},
		tx?: TTx,
	): Promise<TAddressView | null> {
		const existing = (await this.addresses.listByOwner(ownerType, ownerId, tx))[0];
		if (!data.addressLine.trim()) {
			if (!existing) return null;
			await this.addresses.softDelete(existing.id, tx);
			return null;
		}
		const tags = this.normalizeTags([...(data.tags ?? []), 'default']);
		if (existing) {
			return this.update(
				existing.id,
				{ ...data, tags, addressLine: data.addressLine },
				tx,
			);
		}
		return this.create(
			{
				ownerType,
				ownerId,
				addressLine: data.addressLine,
				tags,
				label: data.label ?? null,
				villageId: data.villageId ?? null,
				postalCode: data.postalCode ?? null,
				contactName: data.contactName ?? null,
				contactPhone: data.contactPhone ?? null,
				rt: data.rt ?? null,
				rw: data.rw ?? null,
				latitude: data.latitude ?? null,
				longitude: data.longitude ?? null,
			},
			tx,
		);
	}

	/**
	 * Metres from each given address point to `point`.
	 *
	 * @remarks
	 * `distanceMeters` is null for an address without a point or an unknown id.
	 */
	measureDistances(
		addressIds: string[],
		point: TGeoPoint,
	): Promise<TAddressDistance[]> {
		this.assertPoint(point);
		return this.addresses.measureDistances(addressIds, point);
	}

	private assertOwnerType(ownerType: string): asserts ownerType is TAddressOwnerType {
		if (!OWNER_TYPES.has(ownerType)) {
			throw new AddressOwnerInvalidError(ownerType);
		}
	}

	private requireAddressLine(value: string): string {
		const trimmed = value.trim();
		if (!trimmed) throw new AddressValidationError('addressLine');
		return trimmed;
	}

	private normalizeTags(tags: string[]): string[] {
		const seen = new Set<string>();
		for (const raw of tags) {
			const tag = raw.trim().toLowerCase();
			if (!tag) continue;
			if (!CANONICAL_TAGS.has(tag)) throw new AddressTagInvalidError(tag);
			seen.add(tag);
		}
		return [...seen];
	}

	private coordinates(
		latitude: number | null | undefined,
		longitude: number | null | undefined,
	): Pick<TAddressUpdateData, 'latitude' | 'longitude'> {
		const lat = latitude ?? null;
		const lng = longitude ?? null;
		if (lat === null && lng === null) {
			return { latitude: null, longitude: null };
		}
		if (lat === null || lng === null) throw new AddressCoordinatesError();
		this.assertPoint({ latitude: lat, longitude: lng });
		return { latitude: lat, longitude: lng };
	}

	private assertPoint(point: TGeoPoint) {
		if (
			!Number.isFinite(point.latitude) ||
			!Number.isFinite(point.longitude) ||
			point.latitude < -90 ||
			point.latitude > 90 ||
			point.longitude < -180 ||
			point.longitude > 180
		) {
			throw new AddressCoordinatesError();
		}
	}

	private async assertVillage(villageId: string) {
		const village = await this.villages.findById(villageId);
		if (!village) {
			throw new AddressValidationError('villageId', 'location.villageNotFound');
		}
	}

	private async toViews(rows: TAddressSelect[]): Promise<TAddressView[]> {
		const villageIds = [
			...new Set(rows.map((row) => row.villageId).filter(Boolean)),
		] as string[];
		const paths = villageIds.length
			? await this.villages.findVillagePaths(villageIds)
			: [];
		const byVillage = new Map(paths.map((path) => [path.villageId, path]));
		return rows.map((row) => ({
			...row,
			isDefault: row.tags.includes('default'),
			villagePath: row.villageId
				? byVillage.get(row.villageId) ?? null
				: null,
		}));
	}
}
