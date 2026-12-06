import { z } from 'zod';
import { DOCUMENT_ACCESS_ACTIONS, DOCUMENT_STATUSES } from '@drizzle/schemas/document.schema';
import { docDate, docEnum, docId, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the document registry as `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns (a drizzle row, JSON-encoded: dates
 * as ISO strings). `document.controller.ts` checks each against the service's
 * return type with `AssertDoc<DocFits<.>>`, so a column added to a table fails
 * the type check until it is documented here. Nothing here validates a
 * response.
 */

/** One row of the registry (`document.documents`). */
export const documentRecordSchema = z
	.object({
		id: docId('Document id'),
		organizationId: z.string().nullable().describe('Owning organization; null = company-wide'),
		code: z.string().describe('Document code allocated by the owning module'),
		documentType: z.string().describe('Code type of the code (`QT`, `INV`, ...) or the free type of the owning module'),
		title: z.string().describe('Printed name'),
		templateId: z.string().nullable().describe('Template it was made from'),
		module: z.string().nullable().describe('Owning module of the source row'),
		sourceType: z.string().nullable().describe('Source table discriminator'),
		sourceId: z.string().nullable().describe('Id of the source row'),
		status: docEnum(DOCUMENT_STATUSES, 'Lifecycle: `draft`, `submitted`, `approved`, `issued`, `void` (kept, never deleted), `expired`, `archived`'),
		issuedOn: docDate('Business date it was issued').nullable(),
		issuedByUserId: docUserId('User who issued it').nullable(),
		approvedByUserId: docUserId('User who approved it').nullable(),
		approvedAt: docTimestamp('When it was approved').nullable(),
		version: z.number().int().describe('Version number; a new version supersedes the old one'),
		isCurrent: z.boolean().describe('False once a newer version supersedes it'),
		supersedesDocumentId: z.string().nullable().describe('Document this version replaces'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Soft-delete marker; a listed row is never deleted').nullable(),
	})
	.meta({ id: 'DocumentRecord' });

/** One live file of a document, with a short-lived inline URL. */
export const documentFileViewSchema = z
	.object({
		id: docId('File id'),
		fileName: z.string().describe('Name derived from the document title and the upload time (the uploader\'s own name is discarded)'),
		mimeType: z.string().nullable(),
		sizeBytes: z.number().describe('Size in bytes'),
		uploadedAt: docTimestamp(),
		url: z.string().describe('Presigned inline URL, valid for five minutes'),
	})
	.meta({ id: 'DocumentFile' });

/** The newest file of a registry row, for the card thumbnail. */
export const documentPreviewSchema = z.object({
	fileId: docId('File id'),
	fileName: z.string(),
	mimeType: z.string().nullable(),
	url: z.string().describe('Presigned inline URL, valid for five minutes; fetching the preview writes no access-trail row'),
});

/** `data` rows of the registry list: a registry row and the preview of its newest file. */
export const documentListRowSchema = documentRecordSchema.extend({
	preview: documentPreviewSchema.nullable().describe('Newest live file; null when the document has none'),
	signedCount: z.number().int().describe('Signatures recorded on the document'),
	pendingSignatureCount: z
		.number()
		.int()
		.describe('Pending signature requests that have not expired yet; signed / (signed + pending) is the list progress'),
});

/** One public share link. */
export const documentShareViewSchema = z
	.object({
		id: docId('Share id'),
		token: z.string().describe('Opaque token of the public link (`/documents/public/v1/shares/{token}`); empty when the token was never stored'),
		sharedAt: docTimestamp(),
		expiresAt: docTimestamp('When the link stops working').nullable(),
		isRevoked: z.boolean().describe('A revoked link answers 404 on the public routes'),
	})
	.meta({ id: 'DocumentShare' });

/** `data` of the detail route: the row with its files, links and access trail. */
export const documentDetailSchema = documentRecordSchema.extend({
	files: z.array(documentFileViewSchema),
	shares: z.array(documentShareViewSchema).describe('Public links, including revoked and expired ones that still have a token'),
	accessTrail: z
		.array(
			z.object({
				id: docId('Trail row id'),
				action: z.enum(DOCUMENT_ACCESS_ACTIONS),
				accessedAt: docTimestamp(),
				accessedByUserId: docUserId('Null for an anonymous public-link hit').nullable(),
			}),
		)
		.describe('Newest 50 access rows, appended on every view, download, share, delete and signed-PDF placement'),
});

/** A reusable template (`document.templates`). */
export const documentTemplateSchema = z
	.object({
		id: docId('Template id'),
		organizationId: z.string().nullable().describe('Owning organization; null = company-wide'),
		code: z.string(),
		name: z.string(),
		documentType: z.string(),
		module: z.string().nullable(),
		version: z.number().int(),
		contentTemplate: z.string().nullable().describe('Template body'),
		numberingPattern: z.string().nullable().describe('Display-only; the numbering authority is the code series'),
		isActive: z.boolean(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'DocumentTemplate' });

/** `data` of the download route: a short-lived URL, not the bytes. */
export const documentDownloadSchema = z.object({
	url: z.string().describe('Presigned download URL, valid for five minutes'),
	fileName: z.string(),
	mimeType: z.string().nullable(),
});
