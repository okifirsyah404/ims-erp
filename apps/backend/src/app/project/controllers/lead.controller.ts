import type { ErpContext } from '@authorization/elysia-auth';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import { container } from 'tsyringe';
import { z } from 'zod';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, noContent, ok, okPaginated } from '@http/response';
import { fileOf } from '@shared/import';
import { xlsxResponse } from '@shared/import';
import { LEAD_SERVICE_TOKEN } from '../constants/di';
import {
	assignLeadSchema,
	createLeadSchema,
	leadActivitySchema,
	leadAttachmentParamSchema,
	leadIdParamSchema,
	leadListQuerySchema,
	leadStatusSchema,
	updateLeadSchema,
} from '../contracts/lead.contract';
import {
	leadActivityRecordSchema,
	leadAttachmentUrlSchema,
	leadDetailSchema,
	leadRecordSchema,
	leadViewSchema,
} from '../contracts/lead-response.contract';
import type { LeadService, TLeadContext } from '../services/lead.service';

/** `/docs` must match what the service returns. */
export type TLeadDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<LeadService['list']>>['data'][number], typeof leadViewSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LeadService['get']>>, typeof leadDetailSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LeadService['attachmentUrl']>>, typeof leadAttachmentUrlSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LeadService['create']>>, typeof leadRecordSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LeadService['addActivity']>>, typeof leadActivityRecordSchema>>,
];

const LEAD_NOT_FOUND = 'The lead does not exist, is archived, or is not visible to the caller (`crm.leadNotFound`)';
const LEAD_CLOSED = 'The lead is converted (`won`) and closed (`crm.leadClosed`)';
const ASSIGNEE_INVALID = 'The assignee is not a member of the organization with lead access (`crm.leadAssigneeInvalid`)';

/**
 * REST controller for leads (`/leads`, ADR-0011 step 3b).
 *
 * @remarks
 * HTTP concerns only. `canManage` (`lead:assign`) is resolved with the same
 * dynamic permission resolver the `erp` guard uses, so admin-edited roles
 * apply to the record rule too.
 */
export class LeadController {
	static plugin() {
		const service = container.resolve(LEAD_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);

		const context = async (erp: ErpContext): Promise<TLeadContext> => {
			const roles = erp.member.role.split(',').map((role) => role.trim());
			return {
				organizationId: erp.organizationId,
				actorUserId: erp.session.user.id,
				canManage: await permissions.hasPermission(erp.organizationId, roles, { lead: ['assign'] }),
			};
		};
		const id = (params: unknown) => leadIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'project-leads', prefix: '/projects/leads', tags: ['Projects'], guards: 'erp' })
			.get(
				'',
				async ({ query, erp }) => okPaginated(await service.list(await context(erp), leadListQuerySchema.parse(query))),
				{
					erp: { permission: ['lead:read'] },
					detail: routeDoc({
						summary: 'List leads',
						description:
							'Paginated leads. Callers with `lead:assign` see every lead and may filter by `assigned` (`me`, `unassigned` or a user id); everyone else only sees the leads assigned to them, whatever `assigned` says. `followUpDue=true` lists open leads whose next follow-up is due now or earlier.',
						permission: ['lead:read'],
						query: leadListQuerySchema,
						response: leadViewSchema,
						paginated: true,
					}),
				},
			)
			// WA-2/BE-5: before `/:id`, so `import` is never read as an id.
			.get('/import/template', async () => xlsxResponse(await service.leadTemplate(), 'template-prospek.xlsx'), {
				erp: { permission: ['lead:create'] },
				detail: routeDoc({
					summary: 'Download the lead import template',
					description: 'The `.xlsx` template of the lead import: one row per item, grouped by `leadRef`.',
					permission: ['lead:create'],
					response: { raw: { status: 200, description: 'The template workbook (`template-prospek.xlsx`)', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } },
					errors: [],
				}),
			})
			.post(
				'/import',
				async ({ body, erp }) =>
					ok(await service.importLeads(erp.organizationId, erp.session.user.id, fileOf(body))),
				{
					erp: { permission: ['lead:create'] },
					detail: routeDoc({
						summary: 'Import leads from a spreadsheet',
						description:
							'Imports customer-first leads from a filled `.xlsx`/`.csv` template (2 MB, 2000 rows), one row per item grouped by `leadRef`. Every row is validated first; when any row fails nothing is written and the answer carries `imported: 0` with per-row errors.',
						permission: ['lead:create'],
						upload: { field: 'file', description: 'The filled template, `.xlsx` or `.csv`' },
						response: z.object({ imported: z.number().int(), errors: z.array(z.object({ row: z.number().int(), code: z.string(), value: z.string() })) }),
						errors: { 422: 'The upload is not a valid `.xlsx`/`.csv` file (`common.import.*`)' },
					}),
				},
			)
			.get('/:id', async ({ params, erp }) => ok(await service.get(await context(erp), id(params))), {
				erp: { permission: ['lead:read'] },
				detail: routeDoc({
					summary: 'Get a lead',
					description:
						'One lead with its assignee, the follow-up log (with the author of each entry) and the attachments sent with a website request. Attachment storage keys are never returned: use the attachment URL route.',
					permission: ['lead:read'],
					params: leadIdParamSchema,
					response: leadDetailSchema,
					errors: { 404: LEAD_NOT_FOUND },
				}),
			})
			.get(
				'/:id/attachments/:attachmentId/url',
				async ({ params, erp }) => {
					const { id: leadId, attachmentId } = leadAttachmentParamSchema.parse(params);
					return ok(await service.attachmentUrl(await context(erp), leadId, attachmentId));
				},
				{
					erp: { permission: ['lead:read'] },
					detail: routeDoc({
						summary: 'Get a download URL for a lead attachment',
						description:
							'A pre-signed download URL for one attachment, valid for 300 seconds. The lead must be visible to the caller, as for reading the lead.',
						permission: ['lead:read'],
						params: leadAttachmentParamSchema,
						response: leadAttachmentUrlSchema,
						errors: {
							404: 'The lead is not visible to the caller (`crm.leadNotFound`) or the attachment is not on it (`crm.attachmentNotFound`)',
						},
					}),
				},
			)
			.post(
				'',
				async ({ body, erp, status }) =>
					status(201, created(await service.create(await context(erp), createLeadSchema.parse(body)))),
				{
					erp: { permission: ['lead:create'] },
					detail: routeDoc({
						summary: 'Create a lead',
						description:
							'Creates a lead in status `new` and publishes the `lead.created` notification. The caller owns what they create; a caller with `lead:assign` may instead assign it with `assignedTo` (or leave it unassigned with `null`).',
						permission: ['lead:create'],
						body: createLeadSchema,
						response: leadRecordSchema,
						status: 201,
						errors: { 422: ASSIGNEE_INVALID },
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp }) =>
					ok(await service.update(await context(erp), id(params), updateLeadSchema.parse(body))),
				{
					erp: { permission: ['lead:update'] },
					detail: routeDoc({
						summary: 'Update an open lead',
						description: 'Partial update of the contact and deal fields of a lead that is not converted. Status, assignment and conversion have their own routes.',
						permission: ['lead:update'],
						params: leadIdParamSchema,
						body: updateLeadSchema,
						response: leadRecordSchema,
						errors: { 404: LEAD_NOT_FOUND, 422: LEAD_CLOSED },
					}),
				},
			)
			.post(
				'/:id/status',
				async ({ params, body, erp }) =>
					ok(await service.changeStatus(await context(erp), id(params), leadStatusSchema.parse(body))),
				{
					erp: { permission: ['lead:update'] },
					detail: routeDoc({
						summary: 'Move a lead to another status',
						description:
							'Moves a lead between `new`, `contacted`, `survey` and `quotation`, or marks it `lost` (a reason is required; it is cleared on any other status). `won` is reached only by converting the lead.',
						permission: ['lead:update'],
						params: leadIdParamSchema,
						body: leadStatusSchema,
						response: leadRecordSchema,
						errors: { 404: LEAD_NOT_FOUND, 422: LEAD_CLOSED },
					}),
				},
			)
			.post(
				'/:id/assign',
				async ({ params, body, erp }) =>
					ok(await service.assign(await context(erp), id(params), assignLeadSchema.parse(body).userId)),
				{
					erp: { permission: ['lead:assign'] },
					detail: routeDoc({
						summary: 'Assign or unassign a lead',
						description:
							'Sets the assigned salesperson (`userId`), or unassigns the lead with `null`. The assignee must be a member of the organization whose role can read leads.',
						permission: ['lead:assign'],
						params: leadIdParamSchema,
						body: assignLeadSchema,
						response: leadRecordSchema,
						errors: {
							404: LEAD_NOT_FOUND,
							422: ASSIGNEE_INVALID,
						},
					}),
				},
			)
			.post(
				'/:id/activities',
				async ({ params, body, erp, status }) =>
					status(201, created(await service.addActivity(await context(erp), id(params), leadActivitySchema.parse(body)))),
				{
					erp: { permission: ['lead:update'] },
					detail: routeDoc({
						summary: 'Log a follow-up activity on a lead',
						description:
							'Adds a call, message, meeting, survey or note to the lead\'s follow-up log (`occurredAt` defaults to now). When `nextFollowUpAt` is sent it sets the lead\'s next follow-up, `null` clears it.',
						permission: ['lead:update'],
						params: leadIdParamSchema,
						body: leadActivitySchema,
						response: leadActivityRecordSchema,
						status: 201,
						errors: { 404: LEAD_NOT_FOUND },
					}),
				},
			)
			.post(
				'/:id/convert',
				async ({ params, erp }) =>
					ok(await service.convert(await context(erp), id(params))),
				{
					erp: { permission: ['lead:update'] },
					detail: routeDoc({
						summary: 'Convert a lead',
						description:
							'Marks an open lead `won`. The customer already exists on the lead (customer-first); no customer is created here. Done atomically: of two concurrent conversions only one succeeds.',
						permission: ['lead:update'],
						params: leadIdParamSchema,
						response: leadRecordSchema,
						errors: {
							404: LEAD_NOT_FOUND,
							409: 'The lead is already converted, also when another conversion won the race (`crm.leadAlreadyConverted`)',
							422: 'The lead is lost and must be reopened first (`crm.leadLostReopenFirst`)',
						},
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params, erp }) => {
					await service.archive(await context(erp), id(params));
					return noContent();
				},
				{
					erp: { permission: ['lead:archive'] },
					detail: routeDoc({
						summary: 'Archive a lead',
						description: 'Soft-deletes the lead: it disappears from the lists but its row is kept. `data` is null.',
						permission: ['lead:archive'],
						params: leadIdParamSchema,
						response: z.null(),
						errors: { 404: LEAD_NOT_FOUND },
					}),
				},
			);
	}
}
