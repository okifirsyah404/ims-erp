import type {
	TSupplierAddressSelect,
	TSupplierCompanyAddressSelect,
} from '@drizzle/schemas/supplier.schema';
import type { TAddressView } from '@app/location/contracts/address.repository.interface';

const PERSON_KINDS = ['office', 'other'] as const;
const COMPANY_KINDS = ['office', 'factory', 'warehouse', 'billing', 'other'] as const;

/** Legacy supplier company kind → canonical tag (`factory` has no tag). */
const COMPANY_TAG: Record<string, string | null> = {
	office: 'office',
	factory: 'warehouse',
	warehouse: 'warehouse',
	billing: 'billing',
	other: null,
};

/** Canonical tag → legacy supplier company kind. */
const COMPANY_KIND: Record<string, string> = {
	office: 'office',
	warehouse: 'warehouse',
	billing: 'billing',
	company: 'office',
	shipping: 'office',
	service: 'office',
	site: 'office',
	home: 'office',
};

/** Canonical tags for one legacy supplier kind plus the primary flag. */
export function supplierAddressTags(
	kind: string,
	isPrimary: boolean | undefined,
	owner: 'person' | 'company',
): string[] {
	const tag =
		owner === 'company'
			? (COMPANY_TAG[kind] ?? null)
			: kind === 'office'
				? 'office'
				: null;
	const tags = tag ? [tag] : [];
	if (isPrimary) tags.push('default');
	return tags;
}

function legacyKind<T extends string>(
	tags: string[],
	allowed: readonly T[],
	fallback: T,
): T {
	const tag = tags.find((value) => value !== 'default');
	if (!tag) return fallback;
	const mapped = COMPANY_KIND[tag] ?? tag;
	return (allowed as readonly string[]).includes(mapped) ? (mapped as T) : fallback;
}

export function toSupplierPersonAddress(
	view: TAddressView,
	supplierId: string,
): TSupplierAddressSelect {
	return {
		id: view.id,
		supplierId,
		kind: legacyKind(view.tags, PERSON_KINDS, 'office'),
		label: view.label,
		addressLine: view.addressLine,
		villageId: view.villageId,
		postalCode: view.postalCode,
		isPrimary: view.isDefault,
		createdAt: view.createdAt ?? new Date(0),
		updatedAt: view.updatedAt ?? new Date(0),
		deletedAt: view.deletedAt,
	};
}

export function toSupplierCompanyAddress(
	view: TAddressView,
	companyId: string,
): TSupplierCompanyAddressSelect {
	return {
		id: view.id,
		companyId,
		kind: legacyKind(view.tags, COMPANY_KINDS, 'office'),
		label: view.label,
		contactName: view.contactName,
		contactPhone: view.contactPhone,
		addressLine: view.addressLine,
		villageId: view.villageId,
		postalCode: view.postalCode,
		isPrimary: view.isDefault,
		createdAt: view.createdAt ?? new Date(0),
		updatedAt: view.updatedAt ?? new Date(0),
		deletedAt: view.deletedAt,
	};
}
