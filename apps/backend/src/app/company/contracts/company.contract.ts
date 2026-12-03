import { z } from 'zod';

/** Trimmed optional text; empty becomes `null`. */
const text = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.transform((v) => (v.length === 0 ? null : v))
		.nullish()
		.transform((v) => v ?? null);

/**
 * Editable company profile (letterhead, signatory, default terms).
 *
 * @remarks
 * The flat shape is the API contract. Storage is split: the letterhead
 * address lives in `company.addresses`, the phone, email and website in
 * `company.contacts`. The service keeps them in sync, so clients never see
 * the split. Invoice bank accounts moved to `finance.cash_bank_accounts`
 * (ADR-0024 Q19) and are no longer part of this contract.
 */
export const companyProfileSchema = z.object({
	legalName: z.string().trim().min(1).max(200).describe('Registered legal name (required on the first save)'),
	tradingName: text(200).describe('Trading name; printed instead of the legal name when set. Empty clears it'),
	/** Company code in document numbers (`{COMPANY}`), e.g. `IMS`. */
	documentCode: z
		.string()
		.trim()
		.toUpperCase()
		.regex(/^[A-Z0-9]{1,16}$/)
		.describe('Company code used in document numbers (`{COMPANY}`), 1-16 letters or digits, upper-cased on save (required on the first save)'),
	tagline: text(300).describe('Tagline printed under the name on the letterhead'),
	taxId: text(32).describe('Tax id (NPWP)'),
	addressLine: text(1000).describe('Letterhead address; stored as the primary company address'),
	postalCode: text(10).describe('Postal code of the letterhead address'),
	phone: text(100).describe('Primary phone; stored as the primary phone contact'),
	email: z
		.union([z.literal(''), z.email().max(200)])
		.nullish()
		.transform((v) => (v ? v : null))
		.describe('Primary email address; empty clears it'),
	website: text(200).describe('Website; stored as a non-primary contact'),
	signatoryName: text(200).describe('Name of the person who signs printed documents'),
	signatoryTitle: text(100).describe('Job title of the signatory'),
	defaultQuotationTerms: text(8000).describe('Default terms and conditions text for new quotations'),
	defaultInvoiceTerms: text(8000).describe('Default terms and conditions text for new invoices'),
	warrantyCoverage: text(8000).describe('Warranty coverage text printed on warranty documents'),
	warrantyExclusions: text(8000).describe('Warranty exclusions text printed on warranty documents'),
	warrantyServiceTerms: text(8000).describe('Warranty service terms text printed on warranty documents'),
});

export type TCompanyProfileInput = z.output<typeof companyProfileSchema>;

/**
 * `PUT /company/profile` body. Omitted fields keep their stored value; a
 * present `null` clears a text field.
 */
export const companyProfilePatchSchema = companyProfileSchema.partial();
export type TCompanyProfilePatch = z.output<typeof companyProfilePatchSchema>;

/** What clients get. */
export type TCompanyProfileView = TCompanyProfileInput & {
	/** Short-lived inline URLs of the letterhead logo, signature and onboarding image. */
	logoUrl: string | null;
	signatureUrl: string | null;
	onboardingUrl: string | null;
};

/**
 * Letterhead snapshot other modules render (documents, warranty, invoices).
 *
 * @remarks
 * Read-only projection of the flat profile plus the object-storage keys, so a
 * consumer never touches `company.*` tables directly.
 */
export type TCompanyProfileSnapshot = TCompanyProfileInput & {
	logoObjectKey: string | null;
	signatureObjectKey: string | null;
	onboardingObjectKey: string | null;
};

/** Images on the profile: the letterhead logo, signature and onboarding image. */
export type TCompanyImageKind = 'logo' | 'signature' | 'onboarding';

/**
 * Public branding for unauthenticated surfaces (the login page). Only the
 * display name and the onboarding image URL — no legal, tax or contact data.
 */
export type TCompanyBranding = {
	/** `tradingName ?? legalName`, or `null` before the profile was first saved. */
	name: string | null;
	/** Short-lived inline URL of the onboarding image; `null` when absent. */
	onboardingUrl: string | null;
};

/** Must match the `settings_value_type_check` constraint in `company.settings`. */
export const COMPANY_SETTING_VALUE_TYPES = ['string', 'number', 'boolean', 'json', 'date'] as const;
export type TCompanySettingValueType = (typeof COMPANY_SETTING_VALUE_TYPES)[number];

/** `group` and `key` of a setting: lower-case segments, e.g. `invoice` / `due_days`. */
const settingSegment = z
	.string()
	.trim()
	.regex(/^[a-z][a-z0-9_]{0,63}$/);

export const companySettingParamsSchema = z.object({
	group: settingSegment.describe('Setting group: lower-case letters, digits and `_`, starting with a letter (max 64), e.g. `invoice`'),
	key: settingSegment.describe('Setting key within the group, same format as the group, e.g. `due_days`'),
});

/** Path of `PUT /companies/profile/:kind`, `DELETE /companies/profile/:kind`. */
export const companyImageParamsSchema = z.object({
	kind: z.enum(['logo', 'signature', 'onboarding']).describe('Which image: the letterhead `logo`, the `signature`, or the login-page `onboarding` image'),
});

/**
 * Upsert body. `value: null` clears the value but keeps the row. Type checks
 * (number, boolean, json, date) run in the service, not in the database.
 */
export const companySettingInputSchema = z.object({
	valueType: z
		.enum(COMPANY_SETTING_VALUE_TYPES)
		.describe('How `value` is read; the service checks the text against it: `number` finite number, `boolean` `true`/`false`, `json` parsable JSON, `date` `YYYY-MM-DD`, `string` anything'),
	value: z.string().max(4000).nullable().describe('The value as text (max 4000); `null` clears it but keeps the row'),
});

export type TCompanySettingInput = z.output<typeof companySettingInputSchema>;

/** One company setting as clients see it. Secrets are not part of this contract (ERP-0045). */
export type TCompanySettingView = {
	settingGroup: string;
	settingKey: string;
	valueType: TCompanySettingValueType;
	value: string | null;
};
