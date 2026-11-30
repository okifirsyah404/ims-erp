/**
 * Tax type dialog rules (M10-1), tested on the pure helpers the dialog uses:
 * what is locked, when the form is valid, and which fields a save sends.
 */
import { describe, expect, test } from 'bun:test';
import {
	buildTaxTypeCreate,
	buildTaxTypePatch,
	emptyTaxTypeForm,
	formFromTaxType,
	isTaxTypeFormValid,
	taxTypeLockedFields,
} from '@/components/tax/tax-type-form';
import { TAX_TYPE_KINDS, type TTaxType } from '@/lib/tax-api';

function row(overrides: Partial<TTaxType> = {}): TTaxType {
	return {
		id: 'tt-1',
		organizationId: 'org-1',
		code: 'PPH23-UAT',
		name: 'PPh 23',
		taxType: 'pph',
		rate: '2.0000',
		baseType: 'gross',
		isInclusive: false,
		effectiveFrom: '2999-01-01',
		effectiveTo: null,
		isActive: true,
		inUse: false,
		...overrides,
	};
}

describe('tax type vocabulary', () => {
	test('mirrors the server kinds and has no `vat`', () => {
		expect([...TAX_TYPE_KINDS]).toEqual(['ppn', 'pph', 'ppn_input', 'ppn_output', 'other']);
		expect(TAX_TYPE_KINDS as readonly string[]).not.toContain('vat');
	});
});

describe('create form', () => {
	test('starts with no kind, gross base, not inclusive, active', () => {
		const form = emptyTaxTypeForm();
		expect(form.taxType).toBe('');
		expect(form.baseType).toBe('gross');
		expect(form.isInclusive).toBe(false);
		expect(form.isActive).toBe(true);
		expect(isTaxTypeFormValid(form)).toBe(false);
	});

	test('a PPh 2% row is valid and builds the create body', () => {
		const form = {
			...emptyTaxTypeForm(),
			code: 'pph23-uat',
			name: ' PPh 23 ',
			taxType: 'pph' as const,
			rate: '2',
			effectiveFrom: '2999-01-01',
		};
		expect(isTaxTypeFormValid(form)).toBe(true);
		expect(buildTaxTypeCreate(form)).toEqual({
			code: 'PPH23-UAT',
			name: 'PPh 23',
			taxType: 'pph',
			rate: '2',
			baseType: 'gross',
			isInclusive: false,
			effectiveFrom: '2999-01-01',
			effectiveTo: null,
			isActive: true,
		});
	});

	test('rejects a missing kind, a bad rate and an end before the start', () => {
		const base = { ...emptyTaxTypeForm(), code: 'X', name: 'X', taxType: 'pph' as const, rate: '2', effectiveFrom: '2999-01-01' };
		expect(isTaxTypeFormValid({ ...base, taxType: '' })).toBe(false);
		expect(isTaxTypeFormValid({ ...base, rate: '2.12345' })).toBe(false);
		expect(isTaxTypeFormValid({ ...base, rate: 'abc' })).toBe(false);
		expect(isTaxTypeFormValid({ ...base, effectiveTo: '2998-12-31' })).toBe(false);
	});
});

describe('edit form', () => {
	test('identity is always locked on edit; the rate only when the row is in use', () => {
		expect(taxTypeLockedFields(null)).toEqual({ identity: false, rate: false });
		expect(taxTypeLockedFields(row())).toEqual({ identity: true, rate: false });
		expect(taxTypeLockedFields(row({ inUse: true }))).toEqual({ identity: true, rate: true });
	});

	test('an untouched form sends nothing; a stored 2.0000 reads as 2', () => {
		const original = row();
		const form = formFromTaxType(original);
		expect(form.rate).toBe('2');
		expect(buildTaxTypePatch(original, form)).toEqual({});
	});

	test('a free row sends only the changed rate fields', () => {
		const original = row();
		const patch = buildTaxTypePatch(original, { ...formFromTaxType(original), rate: '2.5', isInclusive: true });
		expect(patch).toEqual({ rate: '2.5', isInclusive: true });
	});

	test('a locked row never sends rate fields, but still sends name and end date', () => {
		const original = row({ inUse: true });
		const patch = buildTaxTypePatch(original, {
			...formFromTaxType(original),
			name: 'PPh 23 (2026)',
			rate: '3',
			baseType: 'net',
			effectiveTo: '3000-12-31',
		});
		expect(patch).toEqual({ name: 'PPh 23 (2026)', effectiveTo: '3000-12-31' });
	});
});
