import { z } from 'zod';
import { DOCUMENT_SIGNATURE_METHODS, SIGNATURE_REQUEST_STATUSES } from '@drizzle/schemas/document.schema';
import { docId, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the signature flow as `/docs` publishes them; checked
 * against `TSignatureView` / `TSignatureRequestView` in the controllers.
 */

/** One signature evidence row. */
export const signatureViewSchema = z
	.object({
		id: docId('Evidence id'),
		documentId: docId('Signed document'),
		documentCode: z.string().nullable().describe('Code of the document; null when it can no longer be read'),
		documentTitle: z.string().nullable(),
		signerUserId: docUserId('Signer; null when never recorded').nullable(),
		signerType: z.string().describe('`internal`, `customer` or `partner`; requests made here are always `internal`'),
		signerName: z.string(),
		signedAt: docTimestamp(),
		method: z.enum(DOCUMENT_SIGNATURE_METHODS),
		ipAddress: z.string().nullable().describe('`x-forwarded-for` of the signing request'),
		signatureImageUrl: z.string().nullable().describe('Presigned snapshot of the image the signer had when signing, valid for five minutes; null when they had none'),
		sourceFileId: z.string().nullable().describe('The PDF the signature was placed on, once placement happened'),
		hasSignedPdf: z.boolean().describe('True once the signed PDF artifact exists; placement is then final'),
	})
	.meta({ id: 'SignatureEvidence' });

/** One signature request. */
export const signatureRequestViewSchema = z
	.object({
		id: docId('Request id'),
		documentId: docId('Document to be signed'),
		documentCode: z.string().nullable(),
		documentTitle: z.string().nullable(),
		documentType: z.string().nullable(),
		requestedByUserId: docUserId('Requester; null when never recorded').nullable(),
		requestedByName: z.string().nullable(),
		signerUserId: docUserId('Signer; null when never recorded (nobody can sign such a request)').nullable(),
		signerName: z.string().describe('Signer display name at request time'),
		status: z.enum(SIGNATURE_REQUEST_STATUSES).describe('Stored state, with a pending request past `expiresAt` already read as `expired`'),
		effectiveStatus: z.enum(SIGNATURE_REQUEST_STATUSES).describe('Same as `status`: expiry is applied when the row is read, no job flips it'),
		note: z.string().nullable().describe('Requester message to the signer'),
		declineReason: z.string().nullable(),
		expiresAt: docTimestamp('After this a pending request can no longer be signed or declined').nullable(),
		respondedAt: docTimestamp('When it was signed, declined or cancelled').nullable(),
		createdAt: docTimestamp(),
		signatureImageUrl: z.string().nullable().optional().describe('Presigned snapshot of the signer image; set on a signed request that used one'),
		sourceFileId: z.string().nullable().optional().describe('The PDF the signature was placed on, once placement happened'),
		hasSignedPdf: z.boolean().optional().describe('True once the signed PDF artifact exists'),
	})
	.meta({ id: 'SignatureRequest' });

/** `data` of the document's Signatures tab. */
export const documentSignatureSectionSchema = z.object({
	signatures: z.array(signatureViewSchema).describe('Evidence rows of the document'),
	requests: z.array(signatureRequestViewSchema).describe('Every request of the document, whatever its state'),
});

/** `data` of the signed-PDF download route. */
export const signedPdfUrlSchema = z.object({
	url: z.string().describe('Presigned download URL, valid for five minutes'),
	fileName: z.string().describe('`<title> - signed` name of the artifact, as a PDF'),
});

/** One entry of the batch signature-image lookup. */
export const userImageEntrySchema = z.object({
	userId: docUserId('Requested user'),
	imageUrl: z.string().nullable().describe('Presigned inline URL, valid for five minutes; null when the user has no image'),
});
