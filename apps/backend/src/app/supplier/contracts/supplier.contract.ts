import type {
	TSupplierCompanySelect,
	TSupplierSelect,
} from '@drizzle/schemas/supplier.schema';
import type { TAddressView } from '@app/location/contracts/address.repository.interface';
import type { TPaginationResult } from '@ims-erp/common';
import { z } from 'zod';

/* ------------------------------------------------------------------------ *
 * Companies
 * ------------------------------------------------------------------------ */

export const supplierCompanyCreateSchema = z.object({
	/**
	 * Optional on create: left empty, the code is generated from
	 * `supplier.code_numberings` (default `{COMPANY}-{ORG}-{TYPE}-{SEQ:5}`). A
	 * typed code is kept as-is, so a short supplier code for the PO `{SUPPLIER}`
	 * token stays possible.
	 */
	code: z.preprocess(
		(value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
		z.string().trim().min(2).max(32).optional().describe('Supplier code (2-32 characters); left empty it is generated from the supplier numbering pattern'),
	),
	name: z.string().min(1).max(200).describe('Supplier name'),
	legalName: z.string().max(200).optional().nullable().describe('Registered legal name'),
	supplierType: z.enum(['company', 'government']).default('company').describe('Kind of supplier'),
	/** L-12-D: NPWP digits only (formatting stripped), 15 or 16; unique among live suppliers. */
	taxId: z
		.string()
		.nullable()
		.transform((value) => (value ?? '').replace(/[^0-9]/g, ''))
		.refine((value) => value.length === 0 || value.length === 15 || value.length === 16)
		.transform((value) => (value.length === 0 ? null : value))
		.optional()
		.describe('NPWP; formatting is stripped, 15 or 16 digits remain; unique among live suppliers; empty clears it'),
	email: z.string().email().optional().nullable().describe('Contact email'),
	phone: z.string().max(30).optional().nullable().describe('Contact phone'),
	website: z.string().max(200).optional().nullable().describe('Website'),
	bankName: z.string().max(200).optional().nullable().describe('Bank name; sending any bank field requires `supplier:read_bank`'),
	bankAccountNumber: z.string().max(100).optional().nullable().describe('Bank account number; requires `supplier:read_bank`'),
	bankAccountHolder: z.string().max(200).optional().nullable().describe('Bank account holder; requires `supplier:read_bank`'),
	notes: z.string().optional().nullable().describe('Free-form notes'),
});

/** Parsed create input for a supplier company. */
export type TSupplierCompanyCreateInput = z.infer<
	typeof supplierCompanyCreateSchema
>;

export const supplierCompanyUpdateSchema =
	supplierCompanyCreateSchema.partial();

/** Parsed update input for a supplier company. */
export type TSupplierCompanyUpdateInput = z.infer<
	typeof supplierCompanyUpdateSchema
>;

export const supplierCompanyListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1-100'),
	search: z.string().min(1).optional().describe('Text to look for in the supplier name or code'),
	status: z.enum(['active', 'inactive']).optional().describe('Only suppliers in this status'),
	sortBy: z.enum(['name', 'code', 'createdAt']).default('name').describe('Sort column'),
	sortDir: z.enum(['asc', 'desc']).default('asc').describe('Sort direction'),
});

/** Parsed list query for supplier companies. */
export type TSupplierCompanyListQuery = z.infer<
	typeof supplierCompanyListQuerySchema
>;

/* ------------------------------------------------------------------------ *
 * People (PIC)
 * ------------------------------------------------------------------------ */

export const supplierCreateSchema = z.object({
	companyId: z.string().uuid().optional().nullable().describe('Supplier company the person works for; empty for an individual supplier'),
	name: z.string().min(1).max(200).describe('Person name'),
	title: z.string().max(100).optional().nullable().describe('Job title'),
	phone: z.string().max(30).optional().nullable().describe('Phone'),
	email: z.string().email().optional().nullable().describe('Email'),
	isPrimary: z.boolean().default(false).describe('Printed on purchase orders; the new primary replaces the company\'s previous one'),
});

/** Parsed create input for a supplier person. */
export type TSupplierCreateInput = z.infer<typeof supplierCreateSchema>;

export const supplierUpdateSchema = supplierCreateSchema.partial();

/** Parsed update input for a supplier person. */
export type TSupplierUpdateInput = z.infer<typeof supplierUpdateSchema>;

export const supplierListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1-100'),
	companyId: z.string().uuid().optional().describe('Only people of this supplier company'),
});

/** Parsed list query for supplier people. */
export type TSupplierListQuery = z.infer<typeof supplierListQuerySchema>;

/** Paginated supplier companies, the response of `GET /suppliers/companies`. */
export type TSupplierCompanyPaginated = TPaginationResult<
	TSupplierCompanySelect[]
>;

/** Paginated supplier people, the response of `GET /suppliers/people`. */
export type TSupplierPaginated = TPaginationResult<TSupplierSelect[]>;

/* ------------------------------------------------------------------------ *
 * Addresses (person + company)
 * ------------------------------------------------------------------------ */

export const supplierCompanyAddressSchema = z
	.object({
		tags: z
			.array(z.string().trim().min(1).max(32))
			.max(8)
			.default(['office'])
			.describe('Canonical tags: default, office, billing, shipping, service, site, warehouse, company'),
		label: z.string().trim().max(100).optional().nullable().describe('Short label'),
		contactName: z.string().trim().max(200).optional().nullable().describe('Contact person at this address'),
		contactPhone: z.string().trim().max(30).optional().nullable().describe('Contact phone at this address'),
		addressLine: z.string().trim().min(1).max(500).describe('Street address'),
		/** Village of `location.villages`; validated through the location contract. */
		villageId: z.uuid().nullish().transform((value) => value ?? null).describe('Village (`location.villages` id); must exist'),
		postalCode: z
			.string()
			.trim()
			.regex(/^[0-9]{0,10}$/)
			.nullish()
			.transform((value) => (value ? value : null))
			.describe('Postal code, up to 10 digits'),
		rt: z.string().trim().max(8).optional().nullable().describe('RT'),
		rw: z.string().trim().max(8).optional().nullable().describe('RW'),
		latitude: z.coerce.number().min(-90).max(90).nullish().transform((value) => value ?? null).describe('Latitude of the address point'),
		longitude: z.coerce.number().min(-180).max(180).nullish().transform((value) => value ?? null).describe('Longitude of the address point'),
	})
	.strict();

export type TSupplierCompanyAddressInput = z.output<
	typeof supplierCompanyAddressSchema
>;

export const updateSupplierCompanyAddressSchema =
	supplierCompanyAddressSchema.partial().strict();

/** Parsed update input for a supplier company address. */
export type TUpdateSupplierCompanyAddressInput = z.output<
	typeof updateSupplierCompanyAddressSchema
>;

export const supplierAddressSchema = z
	.object({
		tags: z
			.array(z.string().trim().min(1).max(32))
			.max(8)
			.default(['office'])
			.describe('Canonical tags: default, office, billing, shipping, service, site, warehouse, company'),
		label: z.string().trim().max(100).optional().nullable().describe('Short label'),
		addressLine: z.string().trim().min(1).max(500).describe('Street address'),
		villageId: z.uuid().nullish().transform((value) => value ?? null).describe('Village (`location.villages` id); must exist'),
		postalCode: z
			.string()
			.trim()
			.regex(/^[0-9]{0,10}$/)
			.nullish()
			.transform((value) => (value ? value : null))
			.describe('Postal code, up to 10 digits'),
		rt: z.string().trim().max(8).optional().nullable().describe('RT'),
		rw: z.string().trim().max(8).optional().nullable().describe('RW'),
		latitude: z.coerce.number().min(-90).max(90).nullish().transform((value) => value ?? null).describe('Latitude of the address point'),
		longitude: z.coerce.number().min(-180).max(180).nullish().transform((value) => value ?? null).describe('Longitude of the address point'),
	})
	.strict();

export type TSupplierAddressInput = z.output<typeof supplierAddressSchema>;

export const updateSupplierAddressSchema =
	supplierAddressSchema.partial().strict();

/** Parsed update input for a supplier person address. */
export type TUpdateSupplierAddressInput = z.output<
	typeof updateSupplierAddressSchema
>;

/** Two-level address param: the owner id and the address id. */
export const supplierAddressParamSchema = z.object({
	id: z.string().uuid().describe('Id of the supplier company or person that owns the address'),
	addressId: z.string().uuid().describe('Id of the address'),
});

/** One supplier company with its people and addresses, the detail view. */
export type TSupplierCompanyView = TSupplierCompanySelect & {
	people: TSupplierSelect[];
	addresses: TAddressView[];
};
