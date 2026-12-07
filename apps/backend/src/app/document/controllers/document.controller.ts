import { type AssertDoc, type DocFits, rawResponseDoc, responseDoc, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { errorEnvelope, ok, okPaginated } from '@http/response';
import { translator } from '@providers/i18n/translator';
import { container } from 'tsyringe';
import { z } from 'zod';
import { DOCUMENT_SERVICE_TOKEN } from '../constants/di';
import {
	publicDocumentViewSchema,
	createDocumentShareSchema,
	createDocumentTemplateSchema,
	documentListQuerySchema,
	issueDocumentSchema,
} from '../contracts/document.contract';
import type {
	TDocumentDetail,
	TDocumentFileView,
	TDocumentListRow,
	TDocumentShareView,
	TPublicDocumentView,
} from '../contracts/document.contract';
import {
	documentDetailSchema,
	documentDownloadSchema,
	documentFileViewSchema,
	documentListRowSchema,
	documentRecordSchema,
	documentShareViewSchema,
	documentTemplateSchema,
} from '../contracts/document-response.contract';
import type { TDocumentSelect, TDocumentTemplateSelect } from '@drizzle/schemas/document.schema';
import {
	DocumentFileNotFoundError,
	DocumentFileStateError,
	DocumentNotFoundError,
	DocumentNotVoidableError,
	DocumentShareNotFoundError,
} from '../errors/document.errors';

/** `/docs` must match the public share view (L-18). */
export type TPublicDocumentDocs = AssertDoc<DocFits<TPublicDocumentView, typeof publicDocumentViewSchema>>;

/** `/docs` must match what `DocumentService` returns for the registry routes. */
export type TDocumentRegistryDocs = [
	AssertDoc<DocFits<TDocumentListRow, typeof documentListRowSchema>>,
	AssertDoc<DocFits<TDocumentDetail, typeof documentDetailSchema>>,
	AssertDoc<DocFits<TDocumentSelect, typeof documentRecordSchema>>,
	AssertDoc<DocFits<TDocumentTemplateSelect, typeof documentTemplateSchema>>,
	AssertDoc<DocFits<TDocumentFileView, typeof documentFileViewSchema>>,
	AssertDoc<DocFits<TDocumentShareView, typeof documentShareViewSchema>>,
];

const documentIdParamsSchema = z.object({ id: z.uuid().describe('Document id') });

const documentFileParamsSchema = z.object({ id: z.uuid().describe('Document id'), fileId: z.uuid().describe('File id (a live file of that document)') });

const documentShareParamsSchema = z.object({ id: z.uuid().describe('Document id'), shareId: z.uuid().describe('Share link id (a link of that document)') });

const templateQuerySchema = z.object({
	organizationId: z.string().min(1).max(64).nullish().describe('Organization whose templates to list, besides the company-wide ones; omit for the company-wide ones only'),
});

const DOCUMENT_NOT_FOUND = 'The document does not exist or was deleted (`document.notFound`)';
const FILE_NOT_FOUND = 'The file does not exist, belongs to another document or was removed (`document.fileNotFound`)';

/**
 * REST controller for the document registry (`/documents`).
 *
 * @remarks
 * Reading needs `document:read`; issuing, voiding, uploading, sharing and
 * template changes need `document:update`; downloads need `document:download`
 * and always append a row to the access trail. Codes come from the numbering
 * authority, never from the client.
 */
export class DocumentController {
	static plugin() {
		const service = container.resolve(DOCUMENT_SERVICE_TOKEN);

		return domainPlugin({
			name: 'documents',
			prefix: '/documents',
			tags: ['Document'],
			guards: 'erp',
		})
			.onError({ as: 'local' }, (ctx) => {
				const { error, set } = ctx;
				const t = translator(ctx);
				if (error instanceof DocumentNotFoundError || error instanceof DocumentFileNotFoundError) {
					set.status = 404;
					return errorEnvelope(404, t('common.notFound'), [{ message: t(error.key) }]);
				}
				if (error instanceof DocumentShareNotFoundError) {
					set.status = 404;
					return errorEnvelope(404, t('common.notFound'), [{ message: t(error.key) }]);
				}
				if (error instanceof DocumentNotVoidableError || error instanceof DocumentFileStateError) {
					set.status = 409;
					return errorEnvelope(409, t('common.conflict'), [{ message: t(error.key) }]);
				}
				return undefined;
			})
			.get('', async ({ query }) => okPaginated(await service.list(query)), {
				query: documentListQuerySchema,
				erp: { permission: ['document:read'] },
				detail: routeDoc({
					summary: 'List documents',
					description:
						'The document registry, newest first, filtered by search (code or title), status, code type, organization, owning module(s) and issue-date range. Each row carries the preview of its newest live file (a short-lived inline URL) and its signature progress (recorded signatures, pending requests); listing never writes an access-trail row.',
					permission: ['document:read'],
					query: documentListQuerySchema,
					response: documentListRowSchema,
					paginated: true,
				}),
			})
			// Static paths first: they must win over `/:id`.
			.get('/types', async () => ok(await service.listTypes()), {
				erp: { permission: ['document:read'] },
				detail: routeDoc({
					summary: 'List document types in use',
					description:
						'Distinct `documentType` values of the live registry rows, sorted, for the type filter of the Files page (U-25). Labels are resolved by the client.',
					permission: ['document:read'],
					response: z.array(z.string().describe('A document type, e.g. `quotation`, `payslip`')),
				}),
			})
			.get(
				'/templates',
				async ({ query }) => ok(await service.listTemplates(query.organizationId ?? null)),
				{
					query: templateQuerySchema,
					erp: { permission: ['document:read'] },
					detail: routeDoc({
						summary: 'List document templates',
						description:
							'The company-wide templates plus, when `organizationId` is given, the templates of that organization. Every version of a template is its own row.',
						permission: ['document:read'],
						query: templateQuerySchema,
						response: documentTemplateSchema.array(),
					}),
				},
			)
			.post(
				'/templates',
				async ({ body }) => ok(await service.createTemplate(createDocumentTemplateSchema.parse(body))),
				{
					erp: { permission: ['document:update'] },
					detail: routeDoc({
						summary: 'Create a document template version',
						description:
							'Creates one template row. A new version of an existing template is a new row with the same code and a higher `version`; the row answers 200 (not 201). The code and version must be unique within the organization (or among company-wide templates when no organization is given).',
						permission: ['document:update'],
						body: createDocumentTemplateSchema,
						response: documentTemplateSchema,
					}),
				},
			)
			.get('/:id', async ({ params, erp }) => ok(await service.detail(params.id, erp.session.user.id)), {
				params: documentIdParamsSchema,
				erp: { permission: ['document:read'] },
				detail: routeDoc({
					summary: 'Get a document',
					description:
						'One document with its live files (short-lived inline URLs), its public share links and the newest 50 access-trail rows. Reading it appends a `view` row to the access trail, attributed to the caller.',
					permission: ['document:read'],
					params: documentIdParamsSchema,
					response: documentDetailSchema,
					errors: { 404: DOCUMENT_NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp }) =>
					ok(await service.issue(issueDocumentSchema.parse(body), erp.session.user.id)),
				{
					erp: { permission: ['document:update'] },
					detail: routeDoc({
						summary: 'Issue a document',
						description:
							'Records an issued copy in the registry (status `issued`, version 1, current) under the code the owning module already allocated; this route allocates no number. `issuedOn` defaults to today in Asia/Jakarta and `issuedByUserId` is the caller. The answer is 200 (not 201).',
						permission: ['document:update'],
						body: issueDocumentSchema,
						response: documentRecordSchema,
					}),
				},
			)
			.post(
				'/:id/void',
				async ({ params, erp }) => ok(await service.void(params.id, erp.session.user.id)),
				{
					params: documentIdParamsSchema,
					erp: { permission: ['document:update'] },
					detail: routeDoc({
						summary: 'Void a document',
						description:
							'Moves a document to `void`; the row, its files and its trail are kept, never deleted. Appends a `delete` row to the access trail, attributed to the caller.',
						permission: ['document:update'],
						params: documentIdParamsSchema,
						response: documentRecordSchema,
						errors: { 404: DOCUMENT_NOT_FOUND, 409: 'The document is already void (`document.notVoidable`)' },
					}),
				},
			)
			.post(
				'/:id/files',
				async ({ params, body, erp }) =>
					ok(await service.uploadFile(params.id, body, erp.session.user.id)),
				{
					params: documentIdParamsSchema,
					erp: { permission: ['document:update'] },
					detail: routeDoc({
						summary: 'Attach a file to a document',
						description:
							'Stores a PDF, PNG, JPG or WebP of at most 10 MB under a fresh object-storage key. The uploader\'s own file name is discarded: the stored name is derived from the document title and the upload time (`_2` is appended when the same second is taken).',
						permission: ['document:update'],
						params: documentIdParamsSchema,
						upload: { field: 'file', description: 'PDF, PNG, JPG or WebP, at most 10 MB' },
						response: documentFileViewSchema,
						errors: {
							404: DOCUMENT_NOT_FOUND,
							409: 'The document is void and takes no files (`document.fileNotAllowed`)',
							422: 'The `file` field is missing, empty, over 10 MB or not a PDF, PNG, JPG or WebP (`common.fileInvalid`)',
						},
					}),
				},
			)
			.delete(
				'/:id/files/:fileId',
				async ({ params, erp }) => {
					const { id, fileId } = documentFileParamsSchema.parse(params);
					await service.deleteFile(id, fileId, erp.session.user.id);
					return ok(null);
				},
				{
					params: documentFileParamsSchema,
					erp: { permission: ['document:update'] },
					detail: routeDoc({
						summary: 'Remove a file of a document',
						description:
							'Soft-deletes the file (the row is kept for the trail) and appends a `delete` row to the access trail. `data` is `null`.',
						permission: ['document:update'],
						params: documentFileParamsSchema,
						response: z.null(),
						errors: { 404: `${DOCUMENT_NOT_FOUND}, or ${FILE_NOT_FOUND}` },
					}),
				},
			)
			.get(
				'/:id/files/:fileId/download',
				async ({ params, erp, request }) => {
					const { id, fileId } = documentFileParamsSchema.parse(params);
					return ok(
						await service.downloadFile(id, fileId, erp.session.user.id, {
							ipAddress: request.headers.get('x-forwarded-for'),
							userAgent: request.headers.get('user-agent'),
						}),
					);
				},
				{
					params: documentFileParamsSchema,
					erp: { permission: ['document:download'] },
					detail: routeDoc({
						summary: 'Get a download URL of a file',
						description:
							'Answers a presigned download URL valid for five minutes (not the bytes) and appends a `download` row to the access trail with the caller, the `x-forwarded-for` address and the user agent.',
						permission: ['document:download'],
						params: documentFileParamsSchema,
						response: documentDownloadSchema,
						errors: { 404: `${DOCUMENT_NOT_FOUND}, or ${FILE_NOT_FOUND}` },
					}),
				},
			)
			.post(
				'/:id/shares',
				async ({ params, body, erp }) => {
					const input = createDocumentShareSchema.parse(body ?? {});
					return ok(await service.createShare(params.id, input.expiresInDays, erp.session.user.id));
				},
				{
					params: documentIdParamsSchema,
					erp: { permission: ['document:update'] },
					detail: routeDoc({
						summary: 'Create a public share link',
						description:
							'Creates a public link with its own random token (never the row id) that expires after `expiresInDays` (default 30, at most 365). Anyone holding the token can read the document and its files at `/documents/public/v1/shares/{token}` without a session until the link expires or is revoked. Appends a `share` row to the access trail.',
						permission: ['document:update'],
						params: documentIdParamsSchema,
						body: createDocumentShareSchema,
						bodyOptional: true,
						response: documentShareViewSchema,
						errors: { 404: DOCUMENT_NOT_FOUND },
					}),
				},
			)
			.delete(
				'/:id/shares/:shareId',
				async ({ params }) => {
					const { id, shareId } = documentShareParamsSchema.parse(params);
					return ok(await service.revokeShare(id, shareId));
				},
				{
					params: documentShareParamsSchema,
					erp: { permission: ['document:update'] },
					detail: routeDoc({
						summary: 'Revoke a public share link',
						description:
							'Marks the link revoked so the public routes answer 404 for its token; the row is kept so the trail stays readable.',
						permission: ['document:update'],
						params: documentShareParamsSchema,
						response: documentShareViewSchema,
						errors: {
							404: `${DOCUMENT_NOT_FOUND}, or the link does not exist or belongs to another document (\`document.shareNotFound\`)`,
						},
					}),
				},
			);
	}
}

const shareTokenParamsSchema = z.object({ token: z.uuid() });

/**
 * Anonymous public share links (`/documents/public/v1/shares/:token`).
 *
 * @remarks
 * The token is the only credential, so the response is a narrow projection:
 * code, type, title, issue date, status and files. No session, no
 * organization, no access trail.
 */
export class PublicDocumentController {
	/**
	 * @param prefix - The public share path: `/documents/public/v1/shares`.
	 */
	static plugin(prefix = '/documents/public/v1/shares') {
		const service = container.resolve(DOCUMENT_SERVICE_TOKEN);

		return domainPlugin({
			name: `public-documents:${prefix}`,
			prefix,
			tags: ['Document'],
		})
			.get('/:token', async ({ params }) => ok(await service.resolvePublicShare(params.token)), {
				params: shareTokenParamsSchema,
				detail: {
					summary: 'Read a shared document',
					description: 'A shared document by its public token (no session); 404 unknown, expired or revoked link',
					...responseDoc(publicDocumentViewSchema, { errors: [404] }),
				},
			})
			.get('/:token/file', async ({ params, redirect }) => redirect(await service.resolvePublicFile(params.token), 302), {
				params: shareTokenParamsSchema,
				detail: {
					summary: 'Open the file of a shared document',
					description: "Redirects to a short-lived URL of the shared document's newest file (no session)",
					...rawResponseDoc({ status: 302, description: 'Redirect to the file' }, [404]),
				},
			});
	}
}
