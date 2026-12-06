import type {
	TCustomerAddressSelect,
	TCustomerCompanyAddressSelect,
} from '@drizzle/schemas/customer.schema';
import type { TAddressView } from '@app/location/contracts/address.repository.interface';

const PERSON_KINDS = ['residence', 'office', 'billing', 'other'] as const;
const COMPANY_KINDS = ['billing', 'shipping', 'service', 'site', 'other'] as const;

/** Canonical tags for one legacy address kind plus the primary flag. */
export function addressTags(
	kind: string,
	isPrimary: boolean | undefined,
): string[] {
	const tag =
		kind === 'residence'
			? 'home'
			: kind === 'other' || !kind
				? null
				: kind;
	const tags = tag ? [tag] : [];
	if (isPrimary) tags.push('default');
	return tags;
}

/** The legacy `kind` of a shared address row, from its first non-default tag. */
function legacyKind<T extends string>(
	tags: string[],
	allowed: readonly T[],
	fallback: T,
): T {
	const tag = tags.find((value) => value !== 'default');
	if (!tag) return fallback;
	if (tag === 'home') return 'residence' as T;
	return (allowed as readonly string[]).includes(tag) ? (tag as T) : fallback;
}

export function toPersonAddress(
	view: TAddressView,
	customerId: string,
): TCustomerAddressSelect {
	return {
		id: view.id,
		customerId,
		kind: legacyKind(view.tags, PERSON_KINDS, 'residence'),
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

export function toCompanyAddress(
	view: TAddressView,
	companyId: string,
): TCustomerCompanyAddressSelect {
	return {
		id: view.id,
		companyId,
		kind: legacyKind(view.tags, COMPANY_KINDS, 'billing'),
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
