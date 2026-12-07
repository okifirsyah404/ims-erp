import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { z } from 'zod';

/* ------------------------------------------------------------------------ *
 * Shared field schemas
 * ------------------------------------------------------------------------ */

/**
 * Request field schemas for the customer endpoints (`/customers`).
 *
 * @remarks
 * Parsed at the controller boundary. Empty strings from forms become `null`;
 * codes are upper-cased; NPWP keeps digits only.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

/**
 * Phone number, normalised to E.164 (`+6281234567890`) with
 * `libphonenumber-js/min` (default region ID, so `0812…` parses). A value the
 * library cannot parse is kept as typed when it only holds phone characters,
 * so rows written before ERP-0114 still save unchanged.
 */
const phoneSchema = z
	.string()
	.trim()
	.max(30)
	.regex(/^[0-9+()\-\s]*$/)
	.nullish()
	.transform((value) => {
		if (!value) return null;
		const parsed = parsePhoneNumberFromString(value, 'ID');
		return parsed?.isValid() ? parsed.number : value;
	});

const emailSchema = z
	.union([z.literal(''), z.email().max(254)])
	.nullish()
	.transform((value) => (value ? value.toLowerCase() : null));

/** Required email of a person: it is the email of their Better Auth account. */
const accountEmailSchema = z
	.email()
	.max(254)
	.transform((value) => value.trim().toLowerCase());

/** Server-side sort of the list endpoints (whitelisted columns). */
const sortSchema = z.enum(['code', 'name', 'status', 'createdAt']).default('name');
const orderSchema = z.enum(['asc', 'desc']).default('asc');

/** NPWP: formatting characters are stripped; 15 (legacy) or 16 digits. */
const taxIdSchema = z
	.string()
	.nullish()
	.transform((value) => (value ?? '').replace(/[^0-9]/g, ''))
	.refine(
		(value) =>
			value.length === 0 || value.length === 15 || value.length === 16,
	)
	.transform((value) => (value.length === 0 ? null : value));

const codeSchema = z
	.string()
	.trim()
	.min(1)
	.max(32)
	.regex(/^[A-Za-z0-9._\-/]+$/)
	.transform((value) => value.toUpperCase());

/**
 * Code on create: optional. Empty or omitted, the service generates it from
 * `customer.code_numberings`; a typed code is kept (upper-cased).
 */
const createCodeSchema = z.preprocess(
	(value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
	codeSchema.optional(),
);

/* ------------------------------------------------------------------------ *
 * Companies
 * ------------------------------------------------------------------------ */

export const createCompanySchema = z
	.object({
		code: createCodeSchema.describe('Company code; empty or omitted, it is generated from the numbering series. Upper-cased, unique among live companies and people.'),
		companyType: z.enum(['company', 'government', 'partner']).default('company').describe('Kind of company'),
		name: z.string().trim().min(1).max(200).describe('Trade name'),
		legalName: optionalText(200).describe('Registered legal name'),
		taxId: taxIdSchema.describe('NPWP: formatting is stripped, 15 or 16 digits; one live company per NPWP'),
		email: emailSchema.describe('Company email'),
		phone: phoneSchema.describe('Phone, normalised to E.164 (`0812…` parses as Indonesian)'),
		website: optionalText(200).describe('Website'),
		status: z.enum(['active', 'inactive']).default('active').describe('`inactive` companies take no new documents'),
		notes: optionalText(2000).describe('Internal notes'),
	})
	.strict();

/** Parsed create input for a customer company. */
export type TCreateCompanyInput = z.output<typeof createCompanySchema>;

// Update keeps the code strict: an existing code is changed, never regenerated.
// The owner (one contact of this company, ERP-0114) is set on update only:
// a new company has no contacts yet.
export const updateCompanySchema = createCompanySchema
	.partial()
	.extend({
		code: codeSchema.optional().describe('New code; must be free among live companies and people'),
		ownerCustomerId: z.uuid().nullish().describe('Moves ownership to this contact of the company, or `null` to clear it'),
	})
	.strict();

/** Parsed update input for a customer company. */
export type TUpdateCompanyInput = z.output<typeof updateCompanySchema>;

export const companyListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	search: z.string().trim().max(100).optional().describe('Matches code, name or legal name'),
	status: z.enum(['active', 'inactive']).optional().describe('Only companies in this status'),
	companyType: z.enum(['company', 'government', 'partner']).optional().describe('Only this kind of company'),
	sort: sortSchema.describe('Sort column'),
	order: orderSchema.describe('Sort direction'),
});

/** Parsed list query for customer companies. */
export type TCompanyListQuery = z.output<typeof companyListQuerySchema>;

/* ------------------------------------------------------------------------ *
 * People (customers)
 * ------------------------------------------------------------------------ */

/**
 * A company created together with its first contact (ERP-0114): the person
 * being created becomes its owner.
 */
const inlineCompanySchema = z
	.object({
		code: createCodeSchema,
		name: z.string().trim().min(1).max(200),
		companyType: z.enum(['company', 'government', 'partner']).default('company'),
	})
	.strict();

/**
 * Create input of a person. Every person gets a Better Auth account
 * (ERP-0114), so `email` is required and lives on that account. A person
 * with `companyId` (or `newCompany`) is a contact, otherwise an individual.
 */
export const createCustomerSchema = z
	.object({
		code: createCodeSchema,
		companyId: z.uuid().nullish().transform((value) => value ?? null),
		newCompany: inlineCompanySchema.nullish().transform((value) => value ?? null),
		/** Make this contact the owner of its company (moves ownership). */
		isOwner: z.boolean().default(false),
		/** Lead capture: create the account but send no credentials email (BE-5). */
		inviteLater: z.boolean().default(false),
		name: z.string().trim().min(1).max(200),
		position: optionalText(100),
		email: accountEmailSchema,
		phone: phoneSchema,
		notes: optionalText(2000),
	})
	.strict()
	.refine((value) => !(value.companyId && value.newCompany), {
		path: ['newCompany'],
		message: 'companyId and newCompany are mutually exclusive',
	});

/** Parsed create input for a customer person. */
export type TCreateCustomerInput = z.output<typeof createCustomerSchema>;

export const updateCustomerSchema = z
	.object({
		code: codeSchema.optional().describe('New code; must be free among live companies and people'),
		companyId: z.uuid().nullish().describe('Moves the person to this company (a contact); `null` makes them an individual'),
		isOwner: z.boolean().optional().describe('Make this contact the owner of its company, or give ownership up'),
		name: z.string().trim().min(1).max(200).optional().describe('Name; also written to the account'),
		position: optionalText(100).optional().describe('Job title'),
		/** Refused once the account email is verified (ERP-0114). */
		email: accountEmailSchema.optional().describe('Account email; refused once verified'),
		phone: phoneSchema.optional().describe('Phone, normalised to E.164'),
		status: z.enum(['active', 'inactive']).optional().describe('Prefer the activate and deactivate routes'),
		notes: optionalText(2000).optional().describe('Internal notes'),
	})
	.strict();

/** Parsed update input for a customer person. */
export type TUpdateCustomerInput = z.output<typeof updateCustomerSchema>;

export const customerListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	search: z.string().trim().max(100).optional().describe('Matches code, name or account email'),
	status: z.enum(['active', 'inactive']).optional().describe('Only people in this status'),
	customerType: z.enum(['individual', 'contact']).optional().describe('`individual` or `contact` of a company'),
	companyId: z.uuid().optional().describe('Only contacts of this company'),
	sort: sortSchema.describe('Sort column'),
	order: orderSchema.describe('Sort direction'),
});

/** Parsed list query for customer people. */
export type TCustomerListQuery = z.output<typeof customerListQuerySchema>;

/* ------------------------------------------------------------------------ *
 * Addresses
 * ------------------------------------------------------------------------ */

/** Shared address shape: canonical tags, optional point, only `village_id` is stored. */
export const companyAddressSchema = z
	.object({
		tags: z
			.array(z.string().trim().min(1).max(32))
			.max(8)
			.default(['billing'])
			.describe('Canonical tags: default, home, office, billing, shipping, service, site, warehouse, company'),
		label: optionalText(100).describe('Short label, e.g. "Head office"'),
		contactName: optionalText(200).describe('Contact at this address'),
		contactPhone: phoneSchema.describe('Phone of that contact, normalised to E.164'),
		addressLine: z.string().trim().min(1).max(500).describe('Street address'),
		villageId: z.uuid().nullish().transform((value) => value ?? null).describe('Village (`location.villages`); the district, city and province follow from it'),
		postalCode: z
			.string()
			.trim()
			.regex(/^[0-9]{0,10}$/)
			.nullish()
			.transform((value) => (value ? value : null))
			.describe('Postal code, digits only'),
		rt: optionalText(8).describe('RT'),
		rw: optionalText(8).describe('RW'),
		latitude: z.coerce.number().min(-90).max(90).nullish().transform((value) => value ?? null).describe('Latitude of the address point'),
		longitude: z.coerce.number().min(-180).max(180).nullish().transform((value) => value ?? null).describe('Longitude of the address point'),
	})
	.strict();

/** Parsed create input for a company address. */
export type TCompanyAddressInput = z.output<typeof companyAddressSchema>;

export const updateCompanyAddressSchema =
	companyAddressSchema.partial().strict();

/** Parsed update input for a company address. */
export type TUpdateCompanyAddressInput = z.output<
	typeof updateCompanyAddressSchema
>;

/** Address of a person (shared shape). */
export const customerAddressSchema = z
	.object({
		tags: z
			.array(z.string().trim().min(1).max(32))
			.max(8)
			.default(['home'])
			.describe('Canonical tags: default, home, office, billing, shipping, service, site, warehouse, company'),
		label: optionalText(100).describe('Short label, e.g. "Home"'),
		addressLine: z.string().trim().min(1).max(500).describe('Street address'),
		villageId: z.uuid().nullish().transform((value) => value ?? null).describe('Village (`location.villages`); the district, city and province follow from it'),
		postalCode: z
			.string()
			.trim()
			.regex(/^[0-9]{0,10}$/)
			.nullish()
			.transform((value) => (value ? value : null))
			.describe('Postal code, digits only'),
		rt: optionalText(8).describe('RT'),
		rw: optionalText(8).describe('RW'),
		latitude: z.coerce.number().min(-90).max(90).nullish().transform((value) => value ?? null).describe('Latitude of the address point'),
		longitude: z.coerce.number().min(-180).max(180).nullish().transform((value) => value ?? null).describe('Longitude of the address point'),
	})
	.strict();

/** Parsed create input for a person address. */
export type TCustomerAddressInput = z.output<typeof customerAddressSchema>;

export const updateCustomerAddressSchema =
	customerAddressSchema.partial().strict();

/** Parsed update input for a person address. */
export type TUpdateCustomerAddressInput = z.output<
	typeof updateCustomerAddressSchema
>;

/* ------------------------------------------------------------------------ *
 * Portal accounts
 * ------------------------------------------------------------------------ */

/** Roles a portal login may hold for its company (owner decision D2). */
export const portalRoleSchema = z.enum(['owner', 'approver', 'finance', 'viewer']);

/** Staff invite of a portal login for a company person. */
export const portalInviteSchema = z
	.object({
		customerId: z.uuid(),
		role: portalRoleSchema.default('owner'),
	})
	.strict();

/** Parsed staff invite input. */
export type TPortalInviteInput = z.output<typeof portalInviteSchema>;

/** Owner invite of a colleague (person of the same company). */
export const portalMemberInviteSchema = z
	.object({
		name: z.string().trim().min(1).max(200),
		email: z.email().max(254),
		role: portalRoleSchema.default('viewer'),
	})
	.strict();

/** Parsed owner invite input. */
export type TPortalMemberInviteInput = z.output<
	typeof portalMemberInviteSchema
>;

/* ------------------------------------------------------------------------ *
 * Params
 * ------------------------------------------------------------------------ */

export const idParamSchema = z.object({ id: z.uuid().describe('Company or person id') });
export const addressParamSchema = z.object({
	id: z.uuid().describe('Company or person id'),
	addressId: z.uuid().describe('Address id'),
});
