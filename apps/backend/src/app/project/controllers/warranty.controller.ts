import { projectContextFor } from '@app/project/utils/project-context';
import { type IPermissionResolver, PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import { container } from 'tsyringe';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { ok, okPaginated } from '@http/response';
import { WARRANTY_SERVICE_TOKEN } from '../constants/di';
import { warrantyBodySchema, warrantyListQuerySchema, warrantyProjectParamSchema } from '../contracts/warranty.contract';
import type { TWarrantyRow } from '../contracts/warranty.contract';
import { warrantyCertificateRowSchema, warrantyCertificateSchema, warrantyDraftSchema } from '../contracts/warranty-response.contract';
import type { TWarrantyDraft, WarrantyService } from '../services/warranty.service';

/** Drift guard: a column or field added to what the service returns fails the type check until it is documented. */
export type TWarrantyDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<WarrantyService['get']>>, ReturnType<typeof warrantyCertificateSchema.nullable>>>,
	AssertDoc<DocFits<TWarrantyRow, typeof warrantyCertificateRowSchema>>,
	AssertDoc<DocFits<TWarrantyDraft, typeof warrantyDraftSchema>>,
];

const PROJECT_NOT_FOUND = 'The project does not exist or is not visible to the caller (`projects.notFound`)';

/**
 * REST controller for warranty certificates
 * (`/warranties`, ADR-0011 step 6b).
 * Reading follows the project (`project:read` + project visibility);
 * saving needs `project:update`.
 */
export class WarrantyController {
	static plugin() {
		const service = container.resolve(WARRANTY_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const projectId = (params: unknown) => warrantyProjectParamSchema.parse(params).projectId;

		return domainPlugin({ name: 'project-warranties', prefix: '/warranties', tags: ['Projects'], guards: 'erp' })
			.get('', async ({ query, erp }) => okPaginated(await service.list(await projectContextFor(permissions, erp), warrantyListQuerySchema.parse(query))), {
				erp: { permission: ['project:read'] },
				detail: routeDoc({
					summary: 'List warranty certificates',
					description:
						'Paginated warranty certificates (Surat Keterangan Garansi) across the projects visible to the caller, newest warranty start first, each with its project code and customer. A caller holding none of `project:assign`, `project:read_cost`, `project:export` or `service_ticket:assign` only sees the certificates of projects they lead or hold a live task in.',
					permission: ['project:read'],
					query: warrantyListQuerySchema,
					response: warrantyCertificateRowSchema,
					paginated: true,
				}),
			})
			.get(
				'/projects/:projectId',
				async ({ params, erp }) => ok(await service.get(await projectContextFor(permissions, erp), projectId(params))),
				{
					erp: { permission: ['project:read'] },
					detail: routeDoc({
						summary: 'Get the warranty certificate of a project',
						description:
							"The project's live warranty certificate, or `data: null` when it has none yet. A project has at most one live certificate.",
						permission: ['project:read'],
						params: warrantyProjectParamSchema,
						response: warrantyCertificateSchema.nullable(),
						errors: { 404: PROJECT_NOT_FOUND },
					}),
				},
			)
			.get(
				'/projects/:projectId/draft',
				async ({ params, erp }) => ok(await service.draft(await projectContextFor(permissions, erp), projectId(params))),
				{
					erp: { permission: ['project:update'] },
					detail: routeDoc({
						summary: 'Prefill a warranty certificate',
						description:
							'Returns the fields of a new certificate without saving anything: one item per order line with the shipped quantities and serial numbers (the order lines when nothing shipped yet), the default warranty length, and the coverage, exclusions and service terms from the company profile (else the built-in defaults). `handoverId` is null: the caller picks the BAST.',
						permission: ['project:update'],
						params: warrantyProjectParamSchema,
						response: warrantyDraftSchema,
						errors: { 404: PROJECT_NOT_FOUND },
					}),
				},
			)
			.put(
				'/projects/:projectId',
				async ({ params, body, erp }) =>
					ok(await service.save(await projectContextFor(permissions, erp), projectId(params), warrantyBodySchema.parse(body))),
				{
					erp: { permission: ['project:update'] },
					detail: routeDoc({
						summary: 'Create or update the warranty certificate of a project',
						description:
							'Saves the one certificate of the project. The first save creates it: the number is issued from the issue date with the customer code, and the certificate is entered into the document registry, in one transaction. A later save updates the content and keeps the number. The warranty starts at the date of the chosen BAST and ends the day before the same date `months` later. Answers 200 for both.',
						permission: ['project:update'],
						params: warrantyProjectParamSchema,
						body: warrantyBodySchema,
						response: warrantyCertificateSchema,
						errors: {
							404: PROJECT_NOT_FOUND,
							409: 'Two saves raced to create the certificate (`aftersales.warrantyExists`); retry to update it',
							422: 'The project is cancelled (`aftersales.warrantyProjectCancelled`) or the BAST is not an issued BAST of this project (`aftersales.warrantyBastRequired`)',
						},
					}),
				},
			);
	}
}
