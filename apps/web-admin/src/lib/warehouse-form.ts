import type { TLocationSelection } from '@/components/inventory/location-cascade';
import { EMPTY_LOCATION_SELECTION } from '@/components/inventory/location-cascade';
// Type-only: does not load Leaflet.
import type { TAddressLocationValue } from '@ims-erp/map/components/address-location-picker';
import type { TWarehouseAddressInput, TWarehouseDetail } from '@/lib/warehouse-api';

/** An address with no text, region or point. */
export const EMPTY_ADDRESS_LOCATION: TAddressLocationValue = {
	addressLine: '',
	villageId: null,
	latitude: null,
	longitude: null,
};

/**
 * The one form state shared by the create dialog (two steps) and the edit
 * dialog (one scrolling form).
 */
export type TWarehouseFormValues = {
	code: string;
	name: string;
	isDefault: boolean;
	isActive: boolean;
	/** Pictures picked but not uploaded yet; the dialog uploads them after saving. */
	imageFiles: File[];
	label: string;
	rt: string;
	rw: string;
	postalCode: string;
	/** Street, village and point: what the shared picker owns. */
	address: TAddressLocationValue;
	/** Province → village presentation state; only `address.villageId` is saved. */
	location: TLocationSelection;
};

/** Per-field errors of the data group. */
export type TWarehouseDataErrors = Partial<Record<'code' | 'name', string>>;

/** Initial values: blank for create, prefilled from the detail for edit. */
export function warehouseFormValues(warehouse?: TWarehouseDetail): TWarehouseFormValues {
	const address = warehouse?.address;
	return {
		code: warehouse?.code ?? '',
		name: warehouse?.name ?? '',
		isDefault: warehouse?.isDefault ?? false,
		isActive: warehouse?.isActive ?? true,
		imageFiles: [],
		label: address?.label ?? '',
		rt: address?.rt ?? '',
		rw: address?.rw ?? '',
		postalCode: address?.postalCode ?? '',
		address: address
			? {
					addressLine: address.addressLine,
					villageId: address.villageId,
					latitude: address.latitude === null ? null : Number(address.latitude),
					longitude: address.longitude === null ? null : Number(address.longitude),
				}
			: EMPTY_ADDRESS_LOCATION,
		// The cascade rebuilds the ancestors from `initialVillageId`.
		location: EMPTY_LOCATION_SELECTION,
	};
}

/**
 * The address part of a create or update body.
 *
 * @returns `null` when the street is empty: the address stays optional and
 * no street means no address.
 */
export function warehouseAddressInput(
	values: TWarehouseFormValues,
): TWarehouseAddressInput | null {
	const addressLine = values.address.addressLine.trim();
	if (!addressLine) return null;
	return {
		label: values.label.trim() || null,
		addressLine,
		rt: values.rt.trim() || null,
		rw: values.rw.trim() || null,
		postalCode: values.postalCode.trim() || null,
		villageId: values.address.villageId,
		latitude: values.address.latitude,
		longitude: values.address.longitude,
	};
}

