import { z } from 'zod';
import { docEnum, docId, docTimestamp, docUserId } from '@http/openapi-fields';
import { SUPPLIER_COMPANY_TYPES, SUPPLIER_STATUSES } from '@drizzle/schemas/supplier.schema';

/** The restricted bank columns of a supplier company (`supplier:read_bank`). */
const BANK_NOTE = 'Present only for callers with `supplier:read_bank`; omitted otherwise';

/** One supplier company. */
export const supplierCompanySchema = z
	.object({
		id: docId('Supplier company id'),
		code: z.string().describe('Supplier code, unique among live suppliers (the `{SUPPLIER}` token of purchase order numbers)'),
		name: z.string().describe('Supplier name'),
		legalName: z.string().nullable().describe('Registered legal name'),
		supplierType: docEnum(SUPPLIER_COMPANY_TYPES, 'Kind of supplier'),
		taxId: z.string().nullable().describe('NPWP, digits only (15 or 16)'),
		email: z.string().nullable().describe('Contact email'),
		phone: z.string().nullable().describe('Contact phone'),
		website: z.string().nullable().describe('Website'),
		bankName: z.string().nullable().optional().describe(`Bank name. ${BANK_NOTE}`),
		bankAccountNumber: z.string().nullable().optional().describe(`Bank account number. ${BANK_NOTE}`),
		bankAccountHolder: z.string().nullable().optional().describe(`Bank account holder. ${BANK_NOTE}`),
		status: docEnum(SUPPLIER_STATUSES, 'An inactive supplier stays readable but cannot be used on new purchase orders'),
		notes: z.string().nullable().describe('Free-form notes'),
		createdBy: docUserId('User who created the supplier').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the supplier was soft-deleted').nullable(),
	})
	.meta({ id: 'SupplierCompany' });

/** One supplier person (person in charge, or an individual supplier). */
export const supplierPersonSchema = z
	.object({
		id: docId('Supplier person id'),
		companyId: docId('Supplier company the person works for; null for an individual supplier').nullable(),
		name: z.string().describe('Person name'),
		title: z.string().nullable().describe('Job title'),
		phone: z.string().nullable().describe('Phone'),
		email: z.string().nullable().describe('Email'),
		isPrimary: z.boolean().describe('Printed on purchase orders; at most one per company'),
		status: docEnum(SUPPLIER_STATUSES),
		notes: z.string().nullable().describe('Free-form notes'),
		createdBy: docUserId('User who created the person').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the person was soft-deleted').nullable(),
	})
	.meta({ id: 'SupplierPerson' });

/** One address of a supplier company. */
export const supplierCompanyAddressRowSchema = z
	.object({
		id: docId('Address id'),
		companyId: docId('Supplier company that owns the address'),
		kind: docEnum(['office', 'factory', 'warehouse', 'billing', 'other'], 'Kind of address'),
		label: z.string().nullable().describe('Short label'),
		contactName: z.string().nullable().describe('Contact person at this address'),
		contactPhone: z.string().nullable().describe('Contact phone at this address'),
		addressLine: z.string().describe('Street address'),
		villageId: docId('Village (`location.villages` id)').nullable(),
		postalCode: z.string().nullable().describe('Postal code'),
		isPrimary: z.boolean().describe('The primary address of the company'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the address was soft-deleted').nullable(),
	})
	.meta({ id: 'SupplierCompanyAddress' });

/** One address of a supplier person. */
export const supplierPersonAddressRowSchema = z
	.object({
		id: docId('Address id'),
		supplierId: docId('Supplier person that owns the address'),
		kind: docEnum(['office', 'other'], 'Kind of address'),
		label: z.string().nullable().describe('Short label'),
		addressLine: z.string().describe('Street address'),
		villageId: docId('Village (`location.villages` id)').nullable(),
		postalCode: z.string().nullable().describe('Postal code'),
		isPrimary: z.boolean().describe('The primary address of the person'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the address was soft-deleted').nullable(),
	})
	.meta({ id: 'SupplierPersonAddress' });

/** The detail view: the company with up to 100 people and its addresses. */
export const supplierCompanyViewSchema = z
	.object({
		...supplierCompanySchema.shape,
		people: z.array(supplierPersonSchema).describe('Live people of the company (first 100)'),
		addresses: z.array(supplierCompanyAddressRowSchema).describe('Live addresses of the company'),
	})
	.meta({ id: 'SupplierCompanyView' });

/** `data` of an import: all rows or none. */
export const supplierImportResultSchema = z.object({
	imported: z.number().int().describe('Companies created; 0 when the file had errors'),
	errors: z
		.array(
			z.object({
				row: z.number().int().describe('Line number in the file'),
				code: z
					.string()
					.describe(
						'`codeInvalid`, `nameInvalid`, `typeInvalid`, `taxIdInvalid`, `emailInvalid`, `phoneInvalid`, `duplicate`, `taxIdTaken` or `codeTaken`',
					),
				value: z.string().describe('The offending value'),
			}),
		)
		.describe('Problems found; when not empty nothing was imported'),
});
