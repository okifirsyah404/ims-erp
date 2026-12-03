import { z } from 'zod';
import { DOCUMENT_STATUSES } from '@drizzle/schemas/document.schema';
import { docDate, docEnum, docId, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the employee Documents tab. The rows belong to the
 * document module (`module = human_resource`, `source_type = employee`);
 * the files themselves are stored by it and only reachable through the
 * short-lived links below.
 */

/** A file of a document: the short-lived link, never the storage key. */
export const employeeDocumentFileSchema = z
	.object({
		id: docId(),
		fileName: z.string(),
		mimeType: z.string().nullable(),
		sizeBytes: z.number().int(),
		uploadedAt: z.string().describe('ISO 8601 timestamp'),
		url: z.string().describe('Short-lived presigned URL; reading the file appends a download row to the trail'),
	})
	.meta({ id: 'EmployeeDocumentFile' });

const documentColumns = {
	id: docId(),
	organizationId: z.string().nullable().describe('`null` = company-wide'),
	code: z.string().describe('Document number, e.g. `DOC-…`'),
	documentType: z.string().describe('employment_agreement, id_card, tax_id, cv, certificate or other'),
	title: z.string(),
	templateId: docId().nullable(),
	module: z.string().nullable().describe('Always `human_resource` here'),
	sourceType: z.string().nullable().describe('Always `employee` here'),
	sourceId: z.string().nullable().describe('The employee id'),
	status: docEnum(DOCUMENT_STATUSES, 'Document status; a `void` document is kept, never deleted'),
	issuedOn: docDate().nullable(),
	issuedByUserId: docUserId().nullable(),
	approvedByUserId: docUserId().nullable(),
	approvedAt: docTimestamp().nullable(),
	version: z.number().int(),
	isCurrent: z.boolean(),
	supersedesDocumentId: docId().nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
};

/** A document of an employee, without its files (create, void). */
export const employeeDocumentRowSchema = z.object(documentColumns).meta({ id: 'EmployeeDocumentRow' });

/** A document of an employee with its files (the Documents tab). */
export const employeeDocumentSchema = z.object({ ...documentColumns, files: z.array(employeeDocumentFileSchema) }).meta({ id: 'EmployeeDocument' });

/** `data` of the download route. */
export const employeeDocumentDownloadSchema = z.object({
	url: z.string().describe('Short-lived presigned download URL'),
	fileName: z.string(),
	mimeType: z.string().nullable(),
});

/** `data` of `POST …/regenerate-pdf`. */
export const employeeAgreementQueuedSchema = z.object({ queued: z.literal(true) });
