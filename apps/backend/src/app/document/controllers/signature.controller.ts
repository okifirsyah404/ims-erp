import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { errorEnvelope, ok, okPaginated } from '@http/response';
import { documentImageFrom, storeDocumentImage } from '@providers/s3/document-image';
import { OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import { translator } from '@providers/i18n/translator';
import { container } from 'tsyringe';
import { z } from 'zod';
import { SIGNATURE_SERVICE_TOKEN } from '../constants/di';
import {
	attachSignedPdfSchema,
	createSignatureRequestsSchema,
	declineSignatureRequestSchema,
	signatureListQuerySchema,
	signatureRequestListQuerySchema,
	signRequestSchema,
	userImagesSchema,
} from '../contracts/signature.contract';
import type { TDocumentSignatureSection, TSignatureRequestView, TSignatureView } from '../contracts/signature.contract';
import {
	documentSignatureSectionSchema,
	signatureRequestViewSchema,
	signatureViewSchema,
	signedPdfUrlSchema,
	userImageEntrySchema,
} from '../contracts/signature-response.contract';
import {
	NotRequestOwnerError,
	NotRequestSignerError,
	SignatureImageNotFoundError,
	SignaturePdfInvalidError,
	SignaturePdfStateError,
	SignatureRequestNotFoundError,
	SignatureRequestStateError,
} from '../errors/signature.errors';

/** `/docs` must match the views the signature service builds. */
export type TSignatureDocs = [
	AssertDoc<DocFits<TSignatureView, typeof signatureViewSchema>>,
	AssertDoc<DocFits<TSignatureRequestView, typeof signatureRequestViewSchema>>,
	AssertDoc<DocFits<TDocumentSignatureSection, typeof documentSignatureSectionSchema>>,
];

const requestParamsSchema = z.object({ id: z.uuid().describe('Signature request id') });

const documentParamsSchema = z.object({ id: z.uuid().describe('Document id') });

const REQUEST_NOT_FOUND = 'The request does not exist (`document.signatureRequestNotFound`)';
const NOT_SIGNER = 'The request is addressed to someone else (`document.notRequestSigner`)';
const NOT_PENDING =
	'The request is not pending, is past its expiry, or was answered meanwhile (`document.signatureRequestState`)';
const IMAGE_INVALID = 'The `file` field is missing, empty, over 2 MB or not a decodable image (`common.imageInvalid`)';

/**
 * REST controller for the signature flow (`/documents/signatures`,
 * ERP-0048/ERP-0049).
 *
 * @remarks
 * Reading the register needs `document:signature_read`; asking others to sign
 * needs `document:signature_request`; acting on a request addressed to the
 * caller (sign, decline, upload one's image) needs `document:signature_sign`.
 * Ownership and state are re-checked in the service — the guard is the first
 * gate, never the only one.
 */
export class SignatureController {
	static plugin() {
		const service = container.resolve(SIGNATURE_SERVICE_TOKEN);
		const storage = container.resolve(OBJECT_STORAGE_TOKEN);

		return domainPlugin({
			name: 'document-signatures',
			prefix: '/documents/signatures',
			tags: ['Document'],
			guards: 'erp',
		})
			.onError({ as: 'local' }, (ctx) => {
				const { error, set } = ctx;
				const t = translator(ctx);
				if (error instanceof SignaturePdfInvalidError) {
					set.status = 422;
					return errorEnvelope(422, t(error.key), [{ message: t(error.key) }]);
				}
				if (
					error instanceof SignatureRequestNotFoundError ||
					error instanceof SignatureImageNotFoundError
				) {
					set.status = 404;
					return errorEnvelope(404, t(error.key), [{ message: t(error.key) }]);
				}
				if (error instanceof NotRequestSignerError || error instanceof NotRequestOwnerError) {
					set.status = 403;
					return errorEnvelope(403, t(error.key), [{ message: t(error.key) }]);
				}
				if (
					error instanceof SignatureRequestStateError ||
					error instanceof SignaturePdfStateError
				) {
					set.status = 409;
					return errorEnvelope(409, t(error.key), [{ message: t(error.key) }]);
				}
				return undefined;
			})
			.get('', async ({ query }) => okPaginated(await service.listSignatures(query)), {
				query: signatureListQuerySchema,
				erp: { permission: ['document:signature_read'] },
				detail: routeDoc({
					summary: 'List signature evidence',
					description:
						'The register of signature evidence rows, filtered by document and signing method. A row is written only when a request is signed; each carries a short-lived snapshot URL of the image the signer had at that moment.',
					permission: ['document:signature_read'],
					query: signatureListQuerySchema,
					response: signatureViewSchema,
					paginated: true,
				}),
			})
			.get(
				'/requests/incoming',
				async ({ query, erp }) =>
					okPaginated(await service.listIncoming(erp.session.user.id, query)),
				{
					query: signatureRequestListQuerySchema,
					erp: { permission: ['document:signature_sign'] },
					detail: routeDoc({
						summary: 'List signature requests addressed to me',
						description:
							'The requests where the caller is the signer. A pending request past its expiry reads as `expired`; `pendingOnly` keeps only the live pending ones.',
						permission: ['document:signature_sign'],
						query: signatureRequestListQuerySchema,
						response: signatureRequestViewSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/requests/outgoing',
				async ({ query, erp }) =>
					okPaginated(await service.listOutgoing(erp.session.user.id, query)),
				{
					query: signatureRequestListQuerySchema,
					erp: { permission: ['document:signature_request'] },
					detail: routeDoc({
						summary: 'List signature requests I made',
						description:
							'The requests the caller created, whatever their state. A pending request past its expiry reads as `expired`; `pendingOnly` keeps only the live pending ones.',
						permission: ['document:signature_request'],
						query: signatureRequestListQuerySchema,
						response: signatureRequestViewSchema,
						paginated: true,
					}),
				},
			)
			.post(
				'/requests',
				async ({ body, erp }) => {
					const input = createSignatureRequestsSchema.parse(body);
					return ok(await service.createRequests(input, erp.session.user.id));
				},
				{
					erp: { permission: ['document:signature_request'] },
					detail: routeDoc({
						summary: 'Ask users to sign a document',
						description:
							'Creates one `pending` request per signer in a batch and notifies the signers (template `document.signature_requested`). Signer ids that match no user are skipped silently, so the answer can hold fewer requests than `signerUserIds` (or none). `expiresAt` is optional: without it a request never expires.',
						permission: ['document:signature_request'],
						body: createSignatureRequestsSchema,
						response: signatureRequestViewSchema.array(),
						errors: { 404: 'The document does not exist (reported as `document.signatureRequestNotFound`)' },
					}),
				},
			)
			.post(
				'/requests/:id/sign',
				async ({ params, body, erp, request }) => {
					const input = signRequestSchema.parse(body ?? {});
					return ok(
						await service.sign(
							params.id,
							erp.session.user.id,
							request.headers.get('x-forwarded-for'),
							input.method,
						),
					);
				},
				{
					params: requestParamsSchema,
					erp: { permission: ['document:signature_sign'] },
					detail: routeDoc({
						summary: 'Sign a request addressed to me',
						description:
							'Moves the request `pending` -> `signed`, writes the immutable evidence row (signer, time, method, `x-forwarded-for` address and a snapshot of the signer\'s current signature image) and notifies the requester. Only the addressed signer may sign. The signed PDF is placed afterwards with `PUT /documents/signatures/requests/{id}/signed-pdf`.',
						permission: ['document:signature_sign'],
						params: requestParamsSchema,
						body: signRequestSchema,
						bodyOptional: true,
						response: signatureViewSchema,
						errors: { 403: NOT_SIGNER, 404: REQUEST_NOT_FOUND, 409: NOT_PENDING },
					}),
				},
			)
			.post(
				'/requests/:id/decline',
				async ({ params, body, erp }) => {
					const input = declineSignatureRequestSchema.parse(body);
					return ok(await service.decline(params.id, erp.session.user.id, input.reason));
				},
				{
					params: requestParamsSchema,
					erp: { permission: ['document:signature_sign'] },
					detail: routeDoc({
						summary: 'Decline a request addressed to me',
						description:
							'Moves the request `pending` -> `declined` with the reason and notifies the requester. Only the addressed signer may decline.',
						permission: ['document:signature_sign'],
						params: requestParamsSchema,
						body: declineSignatureRequestSchema,
						response: signatureRequestViewSchema,
						errors: { 403: NOT_SIGNER, 404: REQUEST_NOT_FOUND, 409: NOT_PENDING },
					}),
				},
			)
			.post(
				'/requests/:id/cancel',
				async ({ params, erp }) =>
					ok(await service.cancel(params.id, erp.session.user.id)),
				{
					params: requestParamsSchema,
					erp: { permission: ['document:signature_request'] },
					detail: routeDoc({
						summary: 'Cancel a request I made',
						description: 'Moves a `pending` request to `cancelled`. Only the requester who created it may cancel.',
						permission: ['document:signature_request'],
						params: requestParamsSchema,
						response: signatureRequestViewSchema,
						errors: {
							403: 'The caller is not the requester who created the request (`document.notRequestOwner`)',
							404: REQUEST_NOT_FOUND,
							409: 'The request is no longer pending (`document.signatureRequestState`)',
						},
					}),
				},
			)
			.put(
				'/requests/:id/signed-pdf',
				async ({ params, body, erp }) =>
					ok(await service.attachSignedPdf(params.id, body, erp.session.user.id)),
				{
					params: requestParamsSchema,
					erp: { permission: ['document:signature_sign'] },
					detail: routeDoc({
						summary: 'Attach the signed PDF',
						description:
							'The browser places the signature image on a PDF page and uploads the finished PDF here, together with the id of the source PDF (a PDF file of the same document). Allowed once, after the request is `signed`: placement is final, a mistake needs a new signature. Appends a `pdf_sign` row to the access trail. Only the addressed signer may call it.',
						permission: ['document:signature_sign'],
						params: requestParamsSchema,
						upload: { field: 'file', description: 'The signed PDF', fields: attachSignedPdfSchema },
						response: signatureViewSchema,
						errors: {
							403: NOT_SIGNER,
							404: 'The request does not exist, or the signer has no evidence row for its document (`document.signatureRequestNotFound`)',
							409: 'The request is not signed yet (`document.signatureRequestState`), or the placement already happened (`document.signaturePdfState`)',
							422: 'The source file is not a PDF of this document, or the uploaded file is not a PDF (`document.signaturePdfInvalid`); or the `file` field is missing, empty or over 10 MB (`common.fileInvalid`)',
						},
					}),
				},
			)
			.get(
				'/requests/:id/signed-pdf',
				async ({ params, erp, request }) =>
					ok(
						await service.signedPdfUrl(params.id, erp.session.user.id, {
							ipAddress: request.headers.get('x-forwarded-for'),
							userAgent: request.headers.get('user-agent'),
						}),
					),
				{
					params: requestParamsSchema,
					erp: { permission: ['document:signature_sign'] },
					detail: routeDoc({
						summary: 'Get the signed PDF URL',
						description:
							'A presigned URL (valid for five minutes) of the signed PDF the caller attached to this request, with a `download` row on the access trail. Only the addressed signer may read it.',
						permission: ['document:signature_sign'],
						params: requestParamsSchema,
						response: signedPdfUrlSchema,
						errors: {
							403: NOT_SIGNER,
							404: REQUEST_NOT_FOUND,
							409: 'No signed PDF was attached yet (`document.signaturePdfState`)',
						},
					}),
				},
			)
			.get('/my-image', async ({ erp }) => ok(await service.myImage(erp.session.user.id)), {
				erp: { permission: ['document:signature_sign'] },
				detail: routeDoc({
					summary: 'Get my signature image URL',
					description: 'A presigned inline URL (valid for five minutes) of the caller\'s own signature image; `data` is `null` when they have none.',
					permission: ['document:signature_sign'],
					response: z.string().nullable().describe('Presigned inline URL; null when the caller has no signature image'),
				}),
			})
			.put(
				'/my-image',
				async ({ body, erp }) => {
					const image = documentImageFrom(body);
					const key = await storeDocumentImage(storage, `signatures/${erp.session.user.id}`, image);
					await service.uploadImage(erp.session.user.id, key);
					return ok(await service.myImage(erp.session.user.id));
				},
				{
					erp: { permission: ['document:signature_sign'] },
					detail: routeDoc({
						summary: 'Upload my signature image',
						description:
							'Stores the caller\'s signature image (any decodable image of at most 2 MB, normalised to WebP) and replaces the previous one. Signatures made earlier keep the snapshot they took. `data` is the new presigned URL.',
						permission: ['document:signature_sign'],
						upload: { field: 'file', description: 'PNG, JPG, WebP, HEIC and other decodable images, at most 2 MB' },
						response: z.string().nullable().describe('Presigned inline URL of the new image'),
						errors: { 422: IMAGE_INVALID },
					}),
				},
			)
			.delete(
				'/my-image',
				async ({ erp }) => {
					await service.deleteImage(erp.session.user.id);
					return ok(null);
				},
				{
					erp: { permission: ['document:signature_sign'] },
					detail: routeDoc({
						summary: 'Remove my signature image',
						description: 'Soft-deletes the caller\'s signature image. Signatures already made keep their snapshot. `data` is `null`.',
						permission: ['document:signature_sign'],
						response: z.null(),
						errors: { 404: 'The caller has no signature image (`document.signatureImageNotFound`)' },
					}),
				},
			)
			.post(
				'/user-images',
				async ({ body }) => {
					const input = userImagesSchema.parse(body);
					const urls = await service.userImages(input.userIds);
					return ok(
						input.userIds.map((userId) => ({ userId, imageUrl: urls.get(userId) ?? null })),
					);
				},
				{
					erp: { permission: ['document:signature_sign'] },
					detail: routeDoc({
						summary: 'Get signature images of many users',
						description:
							'Batch lookup for print layouts: one entry per requested user id, in the request order, with a presigned inline URL (valid for five minutes) or `null` when that user has no image. Any user id may be asked for: there is no check on how the caller relates to those users.',
						permission: ['document:signature_sign'],
						body: userImagesSchema,
						response: userImageEntrySchema.array(),
					}),
				},
			);
	}
}

/**
 * The Signatures tab of one document (`/documents/:id/signatures`).
 *
 * @remarks
 * Mounted on its own so the registry prefix stays untouched; the guard is the
 * same `document:signature_read` action as the register.
 */
export class DocumentSignatureController {
	static plugin() {
		const service = container.resolve(SIGNATURE_SERVICE_TOKEN);

		return domainPlugin({
			name: 'document-signature-section',
			prefix: '/documents',
			tags: ['Document'],
			guards: 'erp',
		}).get('/:id/signatures', async ({ params }) => ok(await service.documentSection(params.id)), {
			params: documentParamsSchema,
			erp: { permission: ['document:signature_read'] },
			detail: routeDoc({
				summary: 'Get the signatures of a document',
				description:
					'The Signatures tab of a document: its evidence rows and every signature request, whatever their state. An unknown document id answers 200 with empty lists, not 404.',
				permission: ['document:signature_read'],
				params: documentParamsSchema,
				response: documentSignatureSectionSchema,
				errors: {},
			}),
		});
	}
}
