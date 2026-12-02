/**
 * Add-investor dialog rules (ERP-0254, IV-11), tested on the pure helpers the
 * dialog uses: which fields are refused, and which body a save sends.
 */
import { describe, expect, test } from 'bun:test';

import {
	emptyInvestorForm,
	investorCreateSchema,
	investorFormFrom,
	investorNextStepKey,
	toCreateInput,
	toUpdateInput,
	type TInvestorFormValues,
} from '@/components/investor/investor-form';
import { schemaIssues } from '@/lib/form-validation';
import type { TInvestorDetail } from '@/lib/investor-api';

const TODAY = '2026-12-02';

function filled(overrides: Partial<TInvestorFormValues> = {}): TInvestorFormValues {
	return {
		...emptyInvestorForm(TODAY),
		name: ' Budi Santoso ',
		email: 'Budi@Example.com',
		capitalAmount: '250000000',
		cashBankAccountId: 'cba-1',
		...overrides,
	};
}

const issues = (values: TInvestorFormValues) => schemaIssues(investorCreateSchema(TODAY), toCreateInput(values));

describe('investor create rules', () => {
	test('an empty form names every required field', () => {
		const found = issues(emptyInvestorForm(TODAY));
		expect(found.name?.key).toBe('required');
		expect(found.email?.key).toBe('required');
		expect(found['initialCapital.amount']?.key).toBe('required');
		expect(found['initialCapital.cashBankAccountId']?.key).toBe('required');
		// The date defaults to today, which is allowed.
		expect(found['initialCapital.effectiveDate']).toBeUndefined();
	});

	test('a complete form passes', () => {
		expect(issues(filled())).toEqual({});
	});

	test('a malformed email or phone is "not valid", not "required"', () => {
		const found = issues(filled({ email: 'budi@', phone: 'abc' }));
		expect(found.email?.key).toBe('invalidFormat');
		expect(found.phone?.key).toBe('invalidFormat');
	});

	test('capital received after today is refused with the date as the limit', () => {
		const found = issues(filled({ capitalDate: '2026-12-03' }));
		expect(found['initialCapital.effectiveDate']).toEqual({ key: 'max', params: { max: TODAY } });
	});

	test('a zero amount is required, not "at least 0,01"', () => {
		expect(issues(filled({ capitalAmount: '0' }))['initialCapital.amount']?.key).toBe('required');
	});
});

describe('investor request bodies', () => {
	test('create trims, lower-cases the email and sends the capital in minor units', () => {
		const body = toCreateInput(filled({ capitalAmount: '1500000.5', capitalNote: '  ', phone: '' }));
		expect(body.name).toBe('Budi Santoso');
		expect(body.email).toBe('budi@example.com');
		expect(body.phone).toBeNull();
		expect(body.initialCapital).toEqual({
			amount: 150_000_050,
			effectiveDate: TODAY,
			cashBankAccountId: 'cba-1',
			note: null,
		});
		expect(body.sendInvitation).toBe(true);
	});

	const investor: TInvestorDetail = {
		id: 'inv-1',
		code: 'INV-0001',
		name: 'Budi Santoso',
		email: 'budi@example.com',
		phone: null,
		status: 'active',
		userId: 'user-1',
		portalStatus: 'active',
		capitalBalance: 0,
		loanOutstanding: 0,
		projectFundActive: 0,
		createdAt: '2026-11-01T00:00:00.000Z',
		taxId: null,
		address: null,
		bankName: 'BCA',
		bankAccountNumber: null,
		bankAccountHolder: null,
		notes: null,
		capitalAgreementId: 'agr-1',
		invitation: null,
	};

	test('edit sends only the changed fields and never the email of a portal user', () => {
		const values = { ...investorFormFrom(investor, TODAY), bankName: 'Mandiri', email: 'other@example.com' };
		expect(toUpdateInput(values, investor)).toEqual({ bankName: 'Mandiri' });
	});

	test('edit may change the email while the investor has no portal user', () => {
		const noUser = { ...investor, userId: null };
		const values = { ...investorFormFrom(noUser, TODAY), email: 'Other@Example.com' };
		expect(toUpdateInput(values, noUser)).toEqual({ email: 'other@example.com' });
	});
});

describe('investorNextStepKey', () => {
	const base = { status: 'active' as const, portalStatus: 'none' as const, capitalBalance: 0, loanOutstanding: 0, projectFundActive: 0 };

	test('inactive investors are told to activate first', () => {
		expect(investorNextStepKey({ ...base, status: 'inactive', capitalBalance: 100 })).toBe('investor.detail.nextInactive');
	});

	test('a new investor needs funds and an invitation', () => {
		expect(investorNextStepKey(base)).toBe('investor.detail.nextActive');
		expect(investorNextStepKey({ ...base, portalStatus: 'active' })).toBe('investor.detail.nextFunds');
	});

	test('with funds, only the portal steps remain', () => {
		const funded = { ...base, capitalBalance: 50_000_000_00 };
		expect(investorNextStepKey(funded)).toBe('investor.detail.nextInvite');
		expect(investorNextStepKey({ ...funded, portalStatus: 'invited' })).toBe('investor.detail.nextClaim');
	});

	test('a funded investor with an active portal account has nothing left (no stale hint)', () => {
		expect(investorNextStepKey({ ...base, loanOutstanding: 1, portalStatus: 'active' })).toBeNull();
	});
});
