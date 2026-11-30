import type {
	TTaxBaseType,
	TTaxType,
	TTaxTypeCreateInput,
	TTaxTypeKind,
	TTaxTypePatch,
} from '@/lib/tax-api';

/**
 * Pure form state of the tax type dialog (M10-1), kept out of the component
 * so the lock and patch rules are unit-testable without rendering a dialog.
 */
export type TTaxTypeFormValues = {
	code: string;
	name: string;
	/** Empty until the user picks one: the kind has no default (RF-31). */
	taxType: TTaxTypeKind | '';
	rate: string;
	baseType: TTaxBaseType;
	isInclusive: boolean;
	effectiveFrom: string;
	effectiveTo: string;
	isActive: boolean;
};

/** Fields the dialog may not edit for a given row. */
export type TTaxTypeLockedFields = {
	/** Code, kind and start date: the row's identity, fixed after create. */
	identity: boolean;
	/** Rate, base and inclusive flag: fixed once the row is in force or used. */
	rate: boolean;
};

/** A `numeric(9,4)` percentage, e.g. `11` or `2.5` (same rule as the server). */
export const RATE_PATTERN = /^\d{1,5}(\.\d{1,4})?$/;

export function emptyTaxTypeForm(): TTaxTypeFormValues {
	return {
		code: '',
		name: '',
		taxType: '',
		rate: '',
		baseType: 'gross',
		isInclusive: false,
		effectiveFrom: '',
		effectiveTo: '',
		isActive: true,
	};
}

/** Form values of an existing row; the rate drops trailing zeros (`2.0000` → `2`). */
export function formFromTaxType(row: TTaxType): TTaxTypeFormValues {
	return {
		code: row.code,
		name: row.name,
		taxType: row.taxType,
		rate: String(Number(row.rate)),
		baseType: row.baseType,
		isInclusive: row.isInclusive,
		effectiveFrom: row.effectiveFrom,
		effectiveTo: row.effectiveTo ?? '',
		isActive: row.isActive,
	};
}

/** What the dialog locks: nothing on create; identity always and rate when in use on edit. */
export function taxTypeLockedFields(row: TTaxType | null): TTaxTypeLockedFields {
	if (!row) return { identity: false, rate: false };
	return { identity: true, rate: row.inUse };
}

/** True when the form can be sent: required fields, a valid rate, ordered dates. */
export function isTaxTypeFormValid(values: TTaxTypeFormValues): boolean {
	return (
		values.code.trim() !== '' &&
		values.name.trim() !== '' &&
		values.taxType !== '' &&
		RATE_PATTERN.test(values.rate.trim()) &&
		values.effectiveFrom !== '' &&
		(values.effectiveTo === '' || values.effectiveTo >= values.effectiveFrom)
	);
}

/** Body of the create call. Assumes {@link isTaxTypeFormValid}. */
export function buildTaxTypeCreate(values: TTaxTypeFormValues): TTaxTypeCreateInput {
	return {
		code: values.code.trim().toUpperCase(),
		name: values.name.trim(),
		taxType: values.taxType as TTaxTypeKind,
		rate: values.rate.trim(),
		baseType: values.baseType,
		isInclusive: values.isInclusive,
		effectiveFrom: values.effectiveFrom,
		effectiveTo: values.effectiveTo || null,
		isActive: values.isActive,
	};
}

/**
 * Only the fields that changed, so a locked row never sends its rate fields
 * and an untouched form sends nothing. Identity fields are never sent.
 */
export function buildTaxTypePatch(original: TTaxType, values: TTaxTypeFormValues): TTaxTypePatch {
	const patch: TTaxTypePatch = {};
	const locked = taxTypeLockedFields(original);
	if (values.name.trim() !== original.name) patch.name = values.name.trim();
	if ((values.effectiveTo || null) !== original.effectiveTo) patch.effectiveTo = values.effectiveTo || null;
	if (values.isActive !== original.isActive) patch.isActive = values.isActive;
	if (!locked.rate) {
		if (Number(values.rate) !== Number(original.rate)) patch.rate = values.rate.trim();
		if (values.baseType !== original.baseType) patch.baseType = values.baseType;
		if (values.isInclusive !== original.isInclusive) patch.isInclusive = values.isInclusive;
	}
	return patch;
}
