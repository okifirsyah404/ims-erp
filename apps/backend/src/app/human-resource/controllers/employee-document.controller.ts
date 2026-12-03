import type { TDocumentFileView, TSourceDocument } from '@app/document/contracts/document.contract';
import type { TDocumentSelect } from '@drizzle/schemas/document.schema';
import { type AssertDoc, type DocFits, renderDoc, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { AGREEMENT_PDF_SERVICE_TOKEN, EMPLOYEE_DOCUMENT_SERVICE_TOKEN } from '../constants/di';
import {
	employeeDocumentCreateSchema,
	employeeDocumentFileParamSchema,
	employeeDocumentParamSchema,
} from '../contracts/employee-document.contract';
import {
	employeeAgreementQueuedSchema,
	employeeDocumentDownloadSchema,
	employeeDocumentFileSchema,
	employeeDocumentRowSchema,
	employeeDocumentSchema,
} from '../contracts/employee-document-response.contract';
import { recordIdParamSchema } from '../contracts/hr-records.contract';
import { HrNotFoundError } from '../errors/hr.errors';
import { hrContext } from './hr-context';

/** Drift guard: the responses are the document module's own types. */
export type TEmployeeDocumentDocs = [
	AssertDoc<DocFits<TSourceDocument, typeof employeeDocumentSchema>>,
	AssertDoc<DocFits<TDocumentSelect, typeof employeeDocumentRowSchema>>,
	AssertDoc<DocFits<TDocumentFileView, typeof employeeDocumentFileSchema>>,
];

const employeeIdSchema = z.object({ id: z.uuid().describe('Employee id') });
const EMPLOYEE_NOT_FOUND = 'The employee does not exist or is not visible to the caller (`hr.notFound.employee`)';
const DOCUMENT_NOT_FOUND = 'The employee is not visible to the caller, or the document does not exist or belongs to another employee (`hr.notFound.employee`, `hr.notFound.document`)';

/**
 * The Documents tab of an employee (ERP-0121). Reading and downloading need
 * `employee:read`; adding, uploading, voiding and regenerating the agreement
 * PDF `employee:update`. Only employees the caller sees (ERP-0034 scope);
 * the files themselves stay with the document module.
 */
export class EmployeeDocumentController {
	static plugin() {
		const service = container.resolve(EMPLOYEE_DOCUMENT_SERVICE_TOKEN);
		const context = hrContext();

		return domainPlugin({ name: 'hr-employee-documents', prefix: '/human-resources/employees', tags: ['Human Resource'], guards: 'erp' })
			.get(
				'/:id/documents',
				async ({ params, erp }) => ok(await service.list((await context(erp)).scope, recordIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['employee:read'] },
					detail: routeDoc({
						summary: 'List the documents of an employee',
						description:
							'The Documents tab: every document of the employee (employment agreement, ID card, tax card, CV, certificates, other) with its files and a short-lived link per file. Only employees the caller sees (own organization, company-level, or any for an application admin). The files stay with the document module.',
						permission: ['employee:read'],
						params: employeeIdSchema,
						response: z.array(employeeDocumentSchema),
						errors: { 404: EMPLOYEE_NOT_FOUND },
					}),
				},
			)
			.post(
				'/:id/documents',
				async ({ params, body, erp, status }) => {
					const ctx = await context(erp);
					return status(201, created(await service.create(ctx.scope, recordIdParamSchema.parse(params).id, employeeDocumentCreateSchema.parse(body))));
				},
				{
					erp: { permission: ['employee:update'] },
					detail: routeDoc({
						summary: 'Open a document for an employee',
						description:
							'Opens a `draft` document on the employee; the title defaults to the type\'s name plus the employee\'s name. An employee has at most one live employment agreement: asking for another returns the existing one (and queues its PDF again when it is still a draft) instead of creating a second. Files are attached afterwards with the upload route.',
						permission: ['employee:update'],
						params: employeeIdSchema,
						body: employeeDocumentCreateSchema,
						response: employeeDocumentRowSchema,
						status: 201,
						successDescription: 'The new draft document, or the existing live employment agreement',
						errors: { 404: EMPLOYEE_NOT_FOUND },
					}),
				},
			)
			.post(
				'/:id/documents/:documentId/files',
				async ({ params, body, erp }) => {
					const { id, documentId } = employeeDocumentParamSchema.parse(params);
					const ctx = await context(erp);
					return ok(await service.upload(ctx.scope, id, documentId, body, ctx.actorUserId));
				},
				{
					erp: { permission: ['employee:update'] },
					detail: routeDoc({
						summary: 'Attach a file to an employee document',
						description:
							'Attaches a PDF, PNG, JPG or WebP file (`multipart/form-data`, field `file`, at most 10 MB) to a live document of the employee. The file gets a name built from the document and the date and is stored under a fresh key, so earlier files are never overwritten.',
						permission: ['employee:update'],
						params: employeeDocumentParamSchema,
						upload: { field: 'file', description: 'A PDF, PNG, JPG or WebP file of at most 10 MB' },
						response: employeeDocumentFileSchema,
						successDescription: 'The stored file with its short-lived link',
						errors: {
							404: DOCUMENT_NOT_FOUND,
							409: 'The document is void and cannot take files (`document.fileNotAllowed`)',
							422: 'The file is missing, empty, over 10 MB or not a PDF, PNG, JPG or WebP (`common.fileInvalid`)',
						},
					}),
				},
			)
			.get(
				'/:id/documents/:documentId/files/:fileId/download',
				async ({ params, erp }) => {
					const { id, documentId, fileId } = employeeDocumentFileParamSchema.parse(params);
					const ctx = await context(erp);
					return ok(await service.download(ctx.scope, id, documentId, fileId, ctx.actorUserId));
				},
				{
					erp: { permission: ['employee:read'] },
					detail: routeDoc({
						summary: 'Get a download link for an employee document file',
						description:
							'A short-lived presigned URL of one file of the document, with its name and MIME type. Each call appends a `download` row to the document\'s access trail, so open it only when the file is really read.',
						permission: ['employee:read'],
						params: employeeDocumentFileParamSchema,
						response: employeeDocumentDownloadSchema,
						errors: {
							404: `${DOCUMENT_NOT_FOUND}, or the file does not exist or was removed (\`document.fileNotFound\`)`,
						},
					}),
				},
			)
			.post(
				'/:id/documents/:documentId/void',
				async ({ params, erp }) => {
					const { id, documentId } = employeeDocumentParamSchema.parse(params);
					const ctx = await context(erp);
					return ok(await service.void(ctx.scope, id, documentId, ctx.actorUserId));
				},
				{
					erp: { permission: ['employee:update'] },
					detail: routeDoc({
						summary: 'Void an employee document',
						description: 'Marks the document `void`. The row and its files are kept, never deleted; a void document takes no new files and is no longer the live employment agreement, so a new agreement can be opened. The action is recorded on the access trail.',
						permission: ['employee:update'],
						params: employeeDocumentParamSchema,
						response: employeeDocumentRowSchema,
						successDescription: 'The voided document',
						errors: {
							404: DOCUMENT_NOT_FOUND,
							409: 'The document is already void (`document.notVoidable`)',
						},
					}),
				},
			)
			.post(
				'/:id/documents/:documentId/regenerate-pdf',
				async ({ params, erp }) => {
					const { id, documentId } = employeeDocumentParamSchema.parse(params);
					return ok(await service.regeneratePdf((await context(erp)).scope, id, documentId));
				},
				{
					erp: { permission: ['employee:update'] },
					detail: routeDoc({
						summary: 'Regenerate the employment agreement PDF',
						description: 'Queues the PDF job of the live employment agreement again; the new file appears on the document once the job has run. Only the live employment agreement has a generated PDF.',
						permission: ['employee:update'],
						params: employeeDocumentParamSchema,
						response: employeeAgreementQueuedSchema,
						successDescription: 'The job was queued',
						errors: {
							404: DOCUMENT_NOT_FOUND,
							422: 'The document is not a live employment agreement (`hr.employeeDocument.notAgreement`)',
						},
					}),
				},
			);
	}
}

/**
 * Public render data of the employment agreement print view
 * (`/human-resources/public/v1/render/employment-agreements/:id?token=…`,
 * ERP-0121). The short-lived render token is the only credential; a missing,
 * wrong or expired token answers 404.
 */
export class AgreementRenderController {
	static plugin(prefix = '/human-resources/public/v1/render/employment-agreements') {
		const service = container.resolve(AGREEMENT_PDF_SERVICE_TOKEN);
		return domainPlugin({ name: `agreement-render:${prefix}`, prefix, tags: ['Human Resource'] }).get(
			'/:id',
			async ({ params, query }) => {
				const { id } = z.object({ id: z.uuid() }).parse(params);
				const { token } = z.object({ token: z.string().min(1).max(200) }).parse(query);
				const data = await service.renderData(id, token);
				if (!data) throw new HrNotFoundError('document');
				return ok(data);
			},
			{
				detail: renderDoc(
					'Employment agreement data for the print view (render token, no session); 404 for a missing, wrong or expired token',
					{
						document: 'id, code, title, status of the agreement document',
						employee: 'Identity and employment of the employee (code, name, national id, contacts, type, hire date, birth data)',
						address: 'Home address with village, district, regency and province names (null when none)',
						profile: 'Company profile: name, address, contacts, logo, tax id',
					},
					undefined,
					'Get the employment agreement print data',
				),
			},
		);
	}
}
