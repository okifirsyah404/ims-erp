import { z } from 'zod';
import { SALE_PROJECT_KINDS } from '@drizzle/schemas/sale.schema';
import { docId, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response building blocks shared by the sale documents as `/docs` publishes
 * them.
 *
 * @remarks
 * They describe what the services return (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controllers check each document schema against the
 * service's return type with `AssertDoc<DocFits<…>>`, so a column added to a
 * table fails the type check until it is documented. Nothing here validates a
 * response.
 */

/** The audit columns every sale table carries. */
export const rowTimestampsShape = {
	createdAt: docTimestamp('When the row was created'),
	updatedAt: docTimestamp('When the row was last changed'),
	deletedAt: docTimestamp('Set when the row is soft-deleted').nullable(),
};

/** Customer data frozen onto a document at its last edit (later master-data edits never change it). */
export const customerSnapshotSchema = z
	.object({
		code: z.string().describe('Customer code'),
		name: z.string().describe('Customer name as printed'),
		type: z.string().describe('Customer type (person or company)'),
		email: z.string().nullable(),
		phone: z.string().nullable(),
		whatsapp: z.string().nullable().describe('Kept for old documents; equal to `phone` since the phone/WhatsApp merge'),
		taxId: z.string().nullable().describe('NPWP / tax id'),
		addressLine: z.string().nullable(),
		postalCode: z.string().nullable(),
	})
	.describe('Customer data frozen onto the document')
	.meta({ id: 'SalesCustomerSnapshot' });

/** The planned billing schedule of a quotation or order. */
export const paymentScheduleSchema = z
	.array(
		z.object({
			label: z.string().describe('Term name, e.g. `DP`, `Siap Kirim`, `Terpasang`'),
			percentBps: z.number().int().describe('Share of the tax base in basis points (3000 = 30%); the terms add up to 10000'),
		}),
	)
	.describe('Planned billing terms')
	.meta({ id: 'SalesPaymentSchedule' });

/** A user shown by name on a document. */
export const personSchema = z
	.object({
		userId: docUserId(),
		name: z.string(),
	})
	.meta({ id: 'SalesPerson' });

/** A public PDF link of a sales document (`POST …/share-link`). */
export const pdfLinkSchema = z
	.object({
		url: z.string().describe('Public download URL of the PDF'),
		fileName: z.string().describe('File name of the PDF'),
		expiresAt: z.string().nullable().describe('ISO 8601 time the link stops working; null = does not expire'),
	})
	.describe('A public link to the document PDF');

/** One status change of a document (`*_status_history`), with who made it. */
export const statusHistoryShape = {
	id: z.string().meta({ format: 'uuid' }).describe('History row id'),
	fromStatus: z.string().nullable().describe('Status before the change; null for the first row'),
	toStatus: z.string().describe('Status after the change'),
	changedBy: docUserId('User who made the change').nullable(),
	changedAt: docTimestamp('When the status changed'),
	note: z.string().nullable().describe('Reason or note recorded with the change'),
	...rowTimestampsShape,
	by: personSchema.nullable().describe('`changedBy` with the name; null when unknown'),
};

/** DB-3-6 (BE-3-6): the project a sales document belongs to (badge on the document header). */
export const projectBadgeSchema = z
	.object({
		id: docId('Project id'),
		code: z.string().describe('Project number'),
		stage: z.string().describe('Current work stage of the project'),
		kind: z.enum(SALE_PROJECT_KINDS).describe('Project kind'),
	})
	.describe('The project of the document')
	.meta({ id: 'SalesProjectBadge' });

/** DB-3-6: the project kind and project id columns of an SPH or order. */
export const projectColumnsShape = {
	projectKind: z
		.enum(SALE_PROJECT_KINDS)
		.describe('`with_installation` or `without_installation`: the kind of the project the deal runs as (both kinds carry goods and service lines)'),
	projectId: z.string().nullable(),
};
