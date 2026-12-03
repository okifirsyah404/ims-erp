import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok, okPaginated } from '@http/response';
import { z } from 'zod';
import { container } from 'tsyringe';
import { EMPLOYEE_DOCUMENT_PORTAL_SERVICE_TOKEN } from '../constants/di';
import { documentDownloadSchema } from '../contracts/document-response.contract';
import {
	declineMyRequestSchema,
	myDocumentListQuerySchema,
	mySignatureRequestsQuerySchema,
} from '../contracts/employee-document-portal.contract';
import { myDocumentSchema, myImageSchema, removedSchema } from '../contracts/employee-document-response.contract';
import { signatureRequestViewSchema, signatureViewSchema } from '../contracts/signature-response.contract';
import type { TMyDocumentView } from '../services/employee-document-portal.service';

/** `/docs` must match the row the portal list returns. */
export type TEmployeeDocumentDocs = [AssertDoc<DocFits<TMyDocumentView, typeof myDocumentSchema>>];

const requestParamsSchema = z.object({ id: z.uuid().describe('Signature request id') });
const documentFileParamsSchema = z.object({
	id: z.uuid().describe('Document id'),
	fileId: z.uuid().describe('File id (a live file of that document), e.g. `fileId` of a listed document'),
});

const WHO = 'Any employee of the active organization may call it (the guard needs their employee record); admin, investor and customer accounts are refused with 403.';
const REQUEST_NOT_FOUND = 'The request does not exist (`document.signatureRequestNotFound`)';
const NOT_SIGNER = 'The request is addressed to someone else (`document.notRequestSigner`)';
const NOT_PENDING =
	'The request is not pending, is past its expiry, or was answered meanwhile (`document.signatureRequestState`)';

/**
 * Employee portal document routes (`/documents/me/*`, Phase C).
 *
 * @remarks
 * Behind the `employee-portal` guard, so the caller is always an employee of the
 * active organization and the user id comes from the session — no route carries
 * a userId. Two surfaces:
 *
 * - **Documents**: the ones issued to the caller's employee record plus the ones
 *   waiting for their signature, and a short-lived download URL per file.
 * - **Signature requests**: the inbox the signature module already computes
 *   (`listIncoming`), plus sign / decline and the caller's own signature image.
 *
 * Unknown ids answer 404 from the underlying services, never 403, so a probe
 * cannot learn whether a document exists.
 */
export class EmployeeDocumentController {
	static plugin() {
		const service = container.resolve(EMPLOYEE_DOCUMENT_PORTAL_SERVICE_TOKEN);

		return domainPlugin({
			name: 'document-employee-portal',
			prefix: '/documents/me',
			tags: ['Document'],
			guards: 'employee-portal',
		})
			.get('/documents', async ({ query, erp }) => okPaginated(await service.list(erp.session.user.id, myDocumentListQuerySchema.parse(query))), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'List my documents',
					description: `The documents of the caller's own employee record (contract, certificate, payslip) plus the documents waiting for their signature, newest first. Each row names its newest live file (\`fileId\`) and the pending signature request addressed to the caller, if any. ${WHO}`,
					query: myDocumentListQuerySchema,
					response: myDocumentSchema,
					paginated: true,
				}),
			})
			.get(
				'/documents/:id/files/:fileId/download',
				async ({ params, erp }) => {
					const { id, fileId } = documentFileParamsSchema.parse(params);
					return ok(await service.download(erp.session.user.id, id, fileId));
				},
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'Get a download URL of a file',
						description: `A presigned download URL valid for five minutes (not the bytes) for one file of a document; appends a \`download\` row to the document's access trail attributed to the caller. ${WHO}`,
						params: documentFileParamsSchema,
						response: documentDownloadSchema,
						errors: {
							404: 'The document does not exist (`document.notFound`), or the file does not exist, belongs to another document or was removed (`document.fileNotFound`)',
						},
					}),
				},
			)
			.get('/signature-requests', async ({ query, erp }) => okPaginated(await service.requests(erp.session.user.id, mySignatureRequestsQuerySchema.parse(query))), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'List my signature requests',
					description: `The signature requests addressed to the caller. A pending request past its expiry reads as \`expired\`. With \`status=pending\` only the live pending ones are returned; any other \`status\` value does not filter. ${WHO}`,
					query: mySignatureRequestsQuerySchema,
					response: signatureRequestViewSchema,
					paginated: true,
				}),
			})
			.post(
				'/signature-requests/:id/sign',
				async ({ params, erp, request }) => {
					const { id } = requestParamsSchema.parse(params);
					return ok(await service.sign(erp.session.user.id, id, { signatureText: null, image: null }, request.headers.get('x-forwarded-for')));
				},
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'Sign a request addressed to me',
						description: `Moves the request \`pending\` -> \`signed\` with the electronic method and writes the immutable evidence row (the caller, the time, the \`x-forwarded-for\` address and a snapshot of their stored signature image). The route takes no body: a typed name or an image sent with it is ignored; the image is the one set with \`PUT /documents/me/signature-image\`. Only the addressed signer may sign. ${WHO}`,
						params: requestParamsSchema,
						response: signatureViewSchema,
						errors: { 403: NOT_SIGNER, 404: REQUEST_NOT_FOUND, 409: NOT_PENDING },
					}),
				},
			)
			.post(
				'/signature-requests/:id/decline',
				async ({ params, body, erp }) => {
					const { id } = requestParamsSchema.parse(params);
					return ok(await service.decline(erp.session.user.id, id, declineMyRequestSchema.parse(body ?? {})));
				},
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'Decline a request addressed to me',
						description: `Moves the request \`pending\` -> \`declined\` and notifies the requester. The reason is optional; \`-\` is stored when it is omitted. Only the addressed signer may decline. ${WHO}`,
						params: requestParamsSchema,
						body: declineMyRequestSchema,
						bodyOptional: true,
						response: signatureRequestViewSchema,
						errors: { 403: NOT_SIGNER, 404: REQUEST_NOT_FOUND, 409: NOT_PENDING },
					}),
				},
			)
			.get('/signature-image', async ({ erp }) => ok({ url: await service.myImage(erp.session.user.id) }), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'Get my signature image URL',
					description: `A presigned inline URL (valid for five minutes) of the caller's own signature image; \`url\` is \`null\` when they have none. ${WHO}`,
					response: myImageSchema,
				}),
			})
			.put('/signature-image', async ({ body, erp }) => ok(await service.uploadImage(erp.session.user.id, body)), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'Upload my signature image',
					description: `Stores the caller's own signature image (any decodable image of at most 2 MB, normalised to WebP) and replaces the previous one. Signatures already made keep the snapshot they took. \`url\` is the presigned inline URL of the new image. ${WHO}`,
					upload: { field: 'file', description: 'PNG, JPG, WebP, HEIC and other decodable images, at most 2 MB' },
					response: myImageSchema,
					errors: { 422: 'The `file` field is missing, empty, over 2 MB or not a decodable image (`common.imageInvalid`)' },
				}),
			})
			.delete('/signature-image', async ({ erp }) => ok(await service.removeImage(erp.session.user.id)), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'Remove my signature image',
					description: `Soft-deletes the caller's own signature image. Signatures already made keep their snapshot. ${WHO}`,
					response: removedSchema,
					errors: { 404: 'The caller has no signature image (`document.signatureImageNotFound`)' },
				}),
			});
	}
}
