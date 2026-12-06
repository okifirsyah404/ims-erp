import type {
	ADDRESS_OWNER_TYPES,
	TAddressSelect,
} from '@drizzle/schemas/location.schema';
import type { TTx } from '@drizzle/types';
import type { TGeoPoint } from '@drizzle/datatypes/geo';

/** Owner kind accepted by the polymorphic address table. */
export type TAddressOwnerType = (typeof ADDRESS_OWNER_TYPES)[number];

/** Fields a caller may set when creating one address. */
export type TAddressCreateData = {
	ownerType: TAddressOwnerType;
	ownerId: string;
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
};

/**
 * Fields a caller may change. Coordinates are an all-or-nothing pair: when
 * either key is present the service resolves both.
 */
export type TAddressUpdateData = Partial<
	Pick<
		TAddressCreateData,
		| 'addressLine'
		| 'tags'
		| 'label'
		| 'villageId'
		| 'postalCode'
		| 'contactName'
		| 'contactPhone'
		| 'rt'
		| 'rw'
	>
> & {
	latitude?: number | null;
	longitude?: number | null;
};

/** One address plus the model-level facts the API returns. */
export type TAddressView = TAddressSelect & {
	isDefault: boolean;
	/** Village → province path, or null when the address has no village. */
	villagePath: {
		villageId: string;
		villageName: string;
		districtId: string | null;
		districtName: string | null;
		regencyId: string | null;
		regencyName: string | null;
		provinceId: string | null;
		provinceName: string | null;
	} | null;
};

/** Metres from one address point to a caller's point. */
export type TAddressDistance = {
	addressId: string;
	distanceMeters: number | null;
};

/**
 * Data-access contract for the polymorphic `location.addresses` table.
 *
 * @remarks
 * Reads exclude soft-deleted rows. Writes accept the caller's transaction so a
 * module can update its own row and the address in one unit of work.
 */
export interface IAddressRepository {
	listByOwner(
		ownerType: TAddressOwnerType,
		ownerId: string,
		tx?: TTx,
	): Promise<TAddressSelect[]>;
	findById(id: string, tx?: TTx): Promise<TAddressSelect | null>;
	create(data: TAddressCreateData, tx?: TTx): Promise<TAddressSelect>;
	update(
		id: string,
		data: TAddressUpdateData,
		tx?: TTx,
	): Promise<TAddressSelect | null>;
	softDelete(id: string, tx?: TTx): Promise<boolean>;
	/** Removes the `default` tag from every live address of the owner except `exceptId`. */
	clearDefault(
		ownerType: TAddressOwnerType,
		ownerId: string,
		exceptId: string | null,
		tx?: TTx,
	): Promise<void>;
	measureDistances(
		addressIds: string[],
		point: TGeoPoint,
	): Promise<TAddressDistance[]>;
}
