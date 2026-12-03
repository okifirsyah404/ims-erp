import { z } from 'zod';
import { COMPANY_SETTING_VALUE_TYPES } from './company.contract';

/**
 * Response bodies of the company routes (`/companies`) as `/docs` publishes
 * them.
 *
 * @remarks
 * The controller checks every schema against the service's return type with
 * `AssertDoc<DocFits<.>>`. Nothing here validates a response.
 */

const nullableText = (description: string) => z.string().nullable().describe(description);

/** The company profile with the inline image URLs (`TCompanyProfileView`). */
export const companyProfileViewSchema = z
	.object({
		legalName: z.string().describe('Registered legal name'),
		tradingName: nullableText('Trading name; printed instead of the legal name when set'),
		documentCode: z.string().describe('Company code used in document numbers (`{COMPANY}`), upper case'),
		tagline: nullableText('Tagline printed under the name on the letterhead'),
		taxId: nullableText('Tax id (NPWP)'),
		addressLine: nullableText('Letterhead address (the primary company address)'),
		postalCode: nullableText('Postal code of the letterhead address'),
		phone: nullableText('Primary phone contact'),
		email: nullableText('Primary email contact'),
		website: nullableText('Website contact'),
		signatoryName: nullableText('Name of the person who signs printed documents'),
		signatoryTitle: nullableText('Job title of the signatory'),
		defaultQuotationTerms: nullableText('Default terms for new quotations'),
		defaultInvoiceTerms: nullableText('Default terms for new invoices'),
		warrantyCoverage: nullableText('Warranty coverage text'),
		warrantyExclusions: nullableText('Warranty exclusions text'),
		warrantyServiceTerms: nullableText('Warranty service terms text'),
		logoUrl: nullableText('Short-lived (one hour) inline URL of the letterhead logo; null when none. The storage key is never returned'),
		signatureUrl: nullableText('Short-lived (one hour) inline URL of the signature image; null when none'),
		onboardingUrl: nullableText('Short-lived (one hour) inline URL of the login-page onboarding image; null when none'),
	})
	.meta({ id: 'CompanyProfile' })
	.describe('The company profile: letterhead data, signatory, default terms and image URLs');

/** `data` of `GET /companies/profile`: null before the first save. */
export const companyProfileOrNullSchema = companyProfileViewSchema.nullable();

/** `data` of `GET /companies/branding`. */
export const companyBrandingSchema = z
	.object({
		name: z.string().nullable().describe('Trading name, else legal name; null before the profile was first saved'),
		onboardingUrl: z.string().nullable().describe('Short-lived (one hour) inline URL of the onboarding image; null when none'),
	})
	.describe('The only company data served without a credential');

/** One company setting (`TCompanySettingView`). */
export const companySettingSchema = z
	.object({
		settingGroup: z.string().describe('Setting group, e.g. `invoice`'),
		settingKey: z.string().describe('Setting key within the group, e.g. `due_days`'),
		valueType: z.enum(COMPANY_SETTING_VALUE_TYPES).describe('How `value` is read'),
		value: z.string().nullable().describe('The value as text; null when cleared'),
	})
	.meta({ id: 'CompanySetting' })
	.describe('One company-wide setting. Secrets are not part of this contract');
