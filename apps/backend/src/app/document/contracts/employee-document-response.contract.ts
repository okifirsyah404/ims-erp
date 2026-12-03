import { z } from 'zod';
import { DOCUMENT_STATUSES } from '@drizzle/schemas/document.schema';
import { docDate, docEnum, docId, docTimestamp } from '@http/openapi-fields';

/** Response bodies of the employee portal's document routes; checked against `TMyDocumentView` in the controller. */

/** One document of the caller's own list. */
export const myDocumentSchema = z.object({
	id: docId('Document id'),
	code: z.string(),
	title: z.string(),
	documentType: z.string(),
	status: docEnum(DOCUMENT_STATUSES, 'Lifecycle of the document'),
	issuedOn: docDate().nullable(),
	createdAt: docTimestamp(),
	pendingSignatureRequestId: z.string().nullable().describe('Pending signature request addressed to the caller for this document; null when none'),
	fileId: z.string().nullable().describe('Newest live file; null when the document has none. Use it with the download route'),
	fileName: z.string().nullable(),
});

/** `data` of the signature image routes: the caller's own image. */
export const myImageSchema = z.object({
	url: z.string().nullable().describe('Presigned inline URL, valid for five minutes; null when the caller has no image'),
});

/** `data` of the image removal route. */
export const removedSchema = z.object({ removed: z.literal(true) });
