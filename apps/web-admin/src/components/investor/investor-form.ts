import { formRule } from '@ims-erp/common';
import { z } from 'zod';

import { rupiahToMinor } from '@/lib/format';
import type {
	TInvestorCreateInput,
	TInvestorDetail,
	TInvestorProfileInput,
	TInvestorUpdateInput,
} from '@/lib/investor-api';

/**
 * Rules and request bodies of the add/edit investor dialog (ERP-0254, IV-11),
 * kept free of React so they are unit-tested on their own.
 */

/** Values as typed: money as a rupiah string (`MoneyInput`), dates `YYYY-MM-DD`. */
export type TInvestorFormValues = {
	name: string;
	email: string;
	phone: string;
	taxId: string;
	address: string;
	bankName: string;
	bankAccountNumber: string;
	bankAccountHolder: string;
	notes: string;
	capitalAmount: string;
	capitalDate: string;
	cashBankAccountId: string;
	capitalNote: string;
	sendInvitation: boolean;
};

/** Field → control id, top to bottom (focus and summary order, RF-16). */
export const INVESTOR_CONTROL_IDS = {
	name: 'investor-name',
	email: 'investor-email',
	phone: 'investor-phone',
	taxId: 'investor-tax-id',
	address: 'investor-address',
	bankName: 'investor-bank-name',
	bankAccountNumber: 'investor-bank-number',
	bankAccountHolder: 'investor-bank-holder',
	notes: 'investor-notes',
	'initialCapital.amount': 'investor-capital-amount',
	'initialCapital.effectiveDate': 'investor-capital-date',
	'initialCapital.cashBankAccountId': 'investor-capital-account',
	'initialCapital.note': 'investor-capital-note',
} as const;
export type TInvestorFieldName = keyof typeof INVESTOR_CONTROL_IDS;
export const INVESTOR_FIELD_ORDER = Object.keys(INVESTOR_CONTROL_IDS) as TInvestorFieldName[];

/** Form value names behind each validated field (blur state, RF-14). */
export const INVESTOR_VALUE_OF: Record<TInvestorFieldName, keyof TInvestorFormValues> = {
	name: 'name',
	email: 'email',
	phone: 'phone',
	taxId: 'taxId',
	address: 'address',
	bankName: 'bankName',
	bankAccountNumber: 'bankAccountNumber',
	bankAccountHolder: 'bankAccountHolder',
	notes: 'notes',
	'initialCapital.amount': 'capitalAmount',
	'initialCapital.effectiveDate': 'capitalDate',
	'initialCapital.cashBankAccountId': 'cashBankAccountId',
	'initialCapital.note': 'capitalNote',
};

const optionalText = (max: number) => z.string().max(max).nullable();
const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Profile rules, shared by create and edit. */
export const investorProfileSchema = z.object({
	name: z.string().trim().min(1).max(200),
	// `min(1)` first: a blank email reads "required", a malformed one "not valid".
	email: z.string().min(1).max(254).regex(EMAIL),
	phone: z
		.string()
		.regex(/^\+?[0-9 ()-]{6,32}$/)
		.nullable(),
	taxId: optionalText(32),
	address: optionalText(1000),
	bankName: optionalText(100),
	bankAccountNumber: z
		.string()
		.regex(/^[0-9 -]{4,64}$/)
		.nullable(),
	bankAccountHolder: optionalText(200),
	notes: optionalText(2000),
});

/**
 * Create rules: the profile plus the initial capital, which is required
 * (IV-11: every investor starts with received capital).
 *
 * @param today - Jakarta business date; the capital cannot be received later than today
 */
export function investorCreateSchema(today: string) {
	return investorProfileSchema.extend({
		initialCapital: z.object({
			// A blank amount reads as 0: worded "required", not "at least 0,01".
			amount: z
				.number()
				.int()
				.refine((value) => value > 0, formRule('required', [])),
			effectiveDate: z
				.string()
				.regex(BUSINESS_DATE)
				.refine((value) => value <= today, formRule('max', [], { max: today })),
			cashBankAccountId: z.string().min(1),
			note: optionalText(500),
		}),
		sendInvitation: z.boolean(),
	});
}

export function emptyInvestorForm(today: string): TInvestorFormValues {
	return {
		name: '',
		email: '',
		phone: '',
		taxId: '',
		address: '',
		bankName: '',
		bankAccountNumber: '',
		bankAccountHolder: '',
		notes: '',
		capitalAmount: '',
		capitalDate: today,
		cashBankAccountId: '',
		capitalNote: '',
		sendInvitation: true,
	};
}

export function investorFormFrom(investor: TInvestorDetail, today: string): TInvestorFormValues {
	return {
		...emptyInvestorForm(today),
		name: investor.name,
		email: investor.email,
		phone: investor.phone ?? '',
		taxId: investor.taxId ?? '',
		address: investor.address ?? '',
		bankName: investor.bankName ?? '',
		bankAccountNumber: investor.bankAccountNumber ?? '',
		bankAccountHolder: investor.bankAccountHolder ?? '',
		notes: investor.notes ?? '',
		sendInvitation: false,
	};
}

const text = (value: string) => value.trim() || null;

/** Money typed in rupiah → minor units; blank or unreadable → 0 (fails the amount rule). */
export function moneyMinor(value: string): number {
	if (value.trim() === '') return 0;
	try {
		return rupiahToMinor(value);
	} catch {
		return 0;
	}
}

export function toProfileInput(values: TInvestorFormValues): TInvestorProfileInput {
	return {
		name: values.name.trim(),
		email: values.email.trim().toLowerCase(),
		phone: text(values.phone),
		taxId: text(values.taxId),
		address: text(values.address),
		bankName: text(values.bankName),
		bankAccountNumber: text(values.bankAccountNumber),
		bankAccountHolder: text(values.bankAccountHolder),
		notes: text(values.notes),
	};
}

/** Body of `POST /investors`. */
export function toCreateInput(values: TInvestorFormValues): TInvestorCreateInput {
	return {
		...toProfileInput(values),
		initialCapital: {
			amount: moneyMinor(values.capitalAmount),
			effectiveDate: values.capitalDate,
			cashBankAccountId: values.cashBankAccountId,
			note: text(values.capitalNote),
		},
		sendInvitation: values.sendInvitation,
	};
}

/**
 * Body of `PATCH /investors/:id`: only the changed fields. The email is left
 * out once the investor has a portal login (the server refuses the change).
 */
export function toUpdateInput(values: TInvestorFormValues, investor: TInvestorDetail): TInvestorUpdateInput {
	const next = toProfileInput(values);
	const before = toProfileInput(investorFormFrom(investor, values.capitalDate));
	const patch: TInvestorUpdateInput = {};
	for (const key of Object.keys(next) as (keyof TInvestorProfileInput)[]) {
		if (key === 'email' && investor.userId) continue;
		if (next[key] !== before[key]) Object.assign(patch, { [key]: next[key] });
	}
	return patch;
}

/** The `finance` key of the "next step" hint under the investor's name. */
export type TInvestorNextStepKey =
	| 'investor.detail.nextInactive'
	| 'investor.detail.nextActive'
	| 'investor.detail.nextFunds'
	| 'investor.detail.nextInvite'
	| 'investor.detail.nextClaim';

/**
 * Which next step the detail page suggests, from what the investor already
 * has (ERP-0256: the hint used to ask for agreements and an invitation even
 * when both were done).
 *
 * @returns null when nothing is left to set up
 */
export function investorNextStepKey(
	investor: Pick<TInvestorDetail, 'status' | 'portalStatus' | 'capitalBalance' | 'loanOutstanding' | 'projectFundActive'>,
): TInvestorNextStepKey | null {
	if (investor.status !== 'active') return 'investor.detail.nextInactive';
	const hasFunds = investor.capitalBalance > 0 || investor.loanOutstanding > 0 || investor.projectFundActive > 0;
	if (!hasFunds) return investor.portalStatus === 'none' ? 'investor.detail.nextActive' : 'investor.detail.nextFunds';
	if (investor.portalStatus === 'none') return 'investor.detail.nextInvite';
	if (investor.portalStatus === 'invited') return 'investor.detail.nextClaim';
	return null;
}
