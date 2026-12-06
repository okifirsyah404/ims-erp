import { z } from 'zod';
import { PORTAL_ROLES, PORTAL_STATUSES } from '@drizzle/schemas/customer.schema';
import { docEnum, docId, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the customer module (`/customers`, `/admin/customers/portal-accounts`)
 * as `/docs` publishes them.
 *
 * @remarks
 * They describe what the services return (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controllers check each against the service's return
 * type with `AssertDoc<DocFits<…>>`, so a column added to a table fails the
 * type check until it is documented here. Nothing here validates a response.
 */

const COMPANY_TYPES = ['company', 'government', 'partner'] as const;
const CUSTOMER_STATUS = ['active', 'inactive'] as const;
const CUSTOMER_TYPES = ['individual', 'contact'] as const;
const COMPANY_ADDRESS_KINDS = ['billing', 'shipping', 'service', 'site', 'other'] as const;
const PERSON_ADDRESS_KINDS = ['residence', 'office', 'billing', 'other'] as const;

/** The short reference to a company or person that other rows show. */
const customerRefSchema = z.object({
	id: docId(),
	code: z.string().describe('Customer code, unique among live companies and people'),
	name: z.string(),
});

/** The Better Auth account of a person (the email lives here, not on the person row). */
const accountSummarySchema = z
	.object({
		id: docUserId('Account (user) id'),
		name: z.string(),
		email: z.string().describe('Sign-in email; locked once verified'),
		emailVerified: z.boolean().describe('True after the first sign-in or a verified link; a verified email can no longer be changed by staff'),
		username: z.string().nullable().describe('Generated username (`{name}_{6 digits}`)'),
		image: z.string().nullable().describe('Presigned URL of the photo'),
	})
	.meta({ id: 'CustomerAccountSummary' });

/** A row of `customer.company_addresses`. */
export const companyAddressViewSchema = z
	.object({
		id: docId('Address id'),
		ownerType: z.string().describe('Polymorphic owner kind (\`customer_company\`)'),
		ownerId: docId('Company the address belongs to'),
		tags: z.array(z.string()).describe('Canonical tags; \`default\` marks the main address'),
		isDefault: z.boolean().describe('Derived from the \`default\` tag'),
		label: z.string().nullable(),
		contactName: z.string().nullable(),
		contactPhone: z.string().nullable().describe('E.164'),
		addressLine: z.string(),
		villageId: docId('Village (\`location.villages\`), the only stored location part').nullable(),
		postalCode: z.string().nullable(),
		rt: z.string().nullable(),
		rw: z.string().nullable(),
		latitude: z.string().nullable().describe('Decimal string with seven decimals'),
		longitude: z.string().nullable().describe('Decimal string with seven decimals'),
		point: z.object({ x: z.number(), y: z.number() }).nullable().describe('PostGIS point (x = longitude, y = latitude)'),
		villagePath: z
			.object({
				villageId: docId('Village id'),
				villageName: z.string(),
				districtId: docId('District id').nullable(),
				districtName: z.string().nullable(),
				regencyId: docId('Regency id').nullable(),
				regencyName: z.string().nullable(),
				provinceId: docId('Province id').nullable(),
				provinceName: z.string().nullable(),
			})
			.nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp('Set when the address was soft-deleted; live rows are null').nullable(),
	})
	.meta({ id: 'CustomerCompanyAddress' });

/** A row of `customer.addresses` (address of a person). */
export const personAddressViewSchema = z
	.object({
		id: docId('Address id'),
		ownerType: z.string().describe('Polymorphic owner kind (\`customer_person\`)'),
		ownerId: docId('Person the address belongs to'),
		tags: z.array(z.string()).describe('Canonical tags; \`default\` marks the main address'),
		isDefault: z.boolean().describe('Derived from the \`default\` tag'),
		label: z.string().nullable(),
		addressLine: z.string(),
		villageId: docId('Village (\`location.villages\`), the only stored location part').nullable(),
		postalCode: z.string().nullable(),
		contactName: z.string().nullable(),
		contactPhone: z.string().nullable(),
		rt: z.string().nullable(),
		rw: z.string().nullable(),
		latitude: z.string().nullable().describe('Decimal string with seven decimals'),
		longitude: z.string().nullable().describe('Decimal string with seven decimals'),
		point: z.object({ x: z.number(), y: z.number() }).nullable().describe('PostGIS point (x = longitude, y = latitude)'),
		villagePath: z
			.object({
				villageId: docId('Village id'),
				villageName: z.string(),
				districtId: docId('District id').nullable(),
				districtName: z.string().nullable(),
				regencyId: docId('Regency id').nullable(),
				regencyName: z.string().nullable(),
				provinceId: docId('Province id').nullable(),
				provinceName: z.string().nullable(),
			})
			.nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp('Set when the address was soft-deleted; live rows are null').nullable(),
	})
	.meta({ id: 'CustomerAddress' });

const companyFields = {
	id: docId('Company id'),
	code: z.string().describe('Upper-case code, unique among live companies and people'),
	name: z.string(),
	legalName: z.string().nullable(),
	companyType: docEnum(COMPANY_TYPES),
	taxId: z.string().nullable().describe('NPWP, digits only (15 or 16); one live company per NPWP'),
	email: z.string().nullable(),
	phone: z.string().nullable().describe('E.164'),
	website: z.string().nullable(),
	status: docEnum(CUSTOMER_STATUS, '`inactive` companies take no new documents'),
	ownerCustomerId: docId('The one owner of the company account (one of its contacts)').nullable(),
	notes: z.string().nullable(),
	createdBy: docUserId('User who created it').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the company was soft-deleted; live rows are null').nullable(),
};

/** A company row, as create, update and activate return it. */
export const companyViewSchema = z.object(companyFields).meta({ id: 'CustomerCompany' });

/** A company as lists show it: with its owner. */
export const companyRowSchema = z
	.object({ ...companyFields, owner: customerRefSchema.nullable().describe('The owner contact, when one is set') })
	.meta({ id: 'CustomerCompanyRow' });

/** One company with its owner and live addresses. */
export const companyDetailSchema = z
	.object({
		...companyFields,
		owner: customerRefSchema.nullable().describe('The owner contact, when one is set'),
		addresses: z.array(companyAddressViewSchema),
	})
	.meta({ id: 'CustomerCompanyDetail' });

const personFields = {
	id: docId('Person id; also the id of the portal login'),
	code: z.string().describe('Upper-case code, unique among live companies and people'),
	companyId: docId('Company this person is a contact of; null for an individual').nullable(),
	name: z.string(),
	position: z.string().nullable(),
	phone: z.string().nullable().describe('E.164'),
	customerType: docEnum(CUSTOMER_TYPES, '`contact` has a company, `individual` does not'),
	status: docEnum(CUSTOMER_STATUS),
	userId: docUserId('Better Auth account of this person').nullable(),
	portalRole: docEnum(PORTAL_ROLES, 'Role of the portal login for its company').nullable(),
	portalStatus: docEnum(PORTAL_STATUSES, 'State of the portal login').nullable(),
	portalInvitedBy: docUserId('Staff user who invited the login; null for a self sign-up').nullable(),
	portalLastLoginAt: docTimestamp('Last portal sign-in').nullable(),
	portalPasswordChangeRequired: z.boolean().describe('True while the account still has its default password'),
	notes: z.string().nullable(),
	createdBy: docUserId('User who created it').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the person was soft-deleted; live rows are null').nullable(),
};

/** A person row, as activate and deactivate return it. */
export const personViewSchema = z.object(personFields).meta({ id: 'CustomerPerson' });

const personRowFields = {
	...personFields,
	account: accountSummarySchema.nullable().describe('Better Auth account; null for rows written before accounts existed'),
	company: customerRefSchema.nullable().describe('The company, for a contact'),
	isOwner: z.boolean().describe('Owns the company account; an individual owns their own'),
};

/** A person as lists show them: with account, company and ownership. */
export const personRowSchema = z.object(personRowFields).meta({ id: 'CustomerPersonRow' });

/** One person with their live addresses. */
export const personDetailSchema = z
	.object({ ...personRowFields, addresses: z.array(personAddressViewSchema) })
	.meta({ id: 'CustomerPersonDetail' });

/** `data` of `POST /customers/people`: the detail plus the credentials, shown once. */
export const personCreatedSchema = z
	.object({
		...personRowFields,
		addresses: z.array(personAddressViewSchema),
		credentials: z
			.object({
				username: z.string().describe('Generated username'),
				password: z.string().describe('Default password `{username}12345678`; returned only here and emailed to the customer'),
			})
			.describe('Returned once, on create'),
	})
	.meta({ id: 'CustomerPersonCreated' });

/** `data` of `POST /customers/people/{id}/photo`. */
export const personPhotoSchema = z.object({ image: z.string().describe('Presigned URL of the new photo') });

/** `data` of `POST /customers/companies/import`. */
export const companyImportResultSchema = z.object({
	imported: z.number().int().describe('Companies created; 0 when any row has an error'),
	errors: z
		.array(
			z.object({
				row: z.number().int().describe('Spreadsheet row number'),
				code: z.string().describe('Error code, translated by the web admin'),
				value: z.string().describe('The offending cell value'),
			}),
		)
		.describe('Row errors; when not empty nothing was imported'),
});

/** `data` of the routes that answer with no payload. */
export const customerNothingSchema = z.null().describe('No payload');

/** One portal login as staff and owners see it (`TPortalAccountView`). */
export const portalAccountViewSchema = z
	.object({
		id: docId("The person's id"),
		customerId: docId('The person behind the login'),
		companyId: docId('Company of the person; null for an individual').nullable(),
		role: z.enum(PORTAL_ROLES).describe('Effective role: the company owner is derived from `companies.owner_customer_id`'),
		status: z.enum(PORTAL_STATUSES),
		user: z.object({ id: docUserId(), name: z.string(), email: z.string() }),
		passwordSet: z.boolean().describe('False until the person has set a password from the emailed link'),
		lastLoginAt: docTimestamp().nullable(),
		createdAt: docTimestamp(),
	})
	.meta({ id: 'PortalAccount' });
