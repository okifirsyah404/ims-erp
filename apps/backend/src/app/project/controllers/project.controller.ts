import type { ErpContext } from '@authorization/elysia-auth';
import { type IPermissionResolver, PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import { container } from 'tsyringe';
import { z } from 'zod';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, ok, okPaginated } from '@http/response';
import {
	HANDOVER_SERVICE_TOKEN,
	MEAL_ALLOWANCE_SERVICE_TOKEN,
	PROJECT_SERVICE_TOKEN,
	PROJECT_SITE_SERVICE_TOKEN,
	SITE_ATTENDANCE_SERVICE_TOKEN,
} from '../constants/di';
import {
	createProjectSiteSchema,
	projectSiteParamSchema,
	projectSiteSchema,
	type TProjectSiteView,
	updateProjectSiteSchema,
} from '../contracts/project-site.contract';
import { siteAttendanceAdminListQuerySchema, siteVisitMealZoneSchema } from '../contracts/site-attendance.contract';
import { bastBodySchema, bastParamSchema } from '../contracts/handover.contract';
import { projectContextFor } from '../utils/project-context';
import {
	bastListQuerySchema,
	costBodySchema,
	costFormFieldsSchema,
	evidenceUploadFieldsSchema,
	evidenceUploadSchema,
	projectChildParamSchema,
	projectIdParamSchema,
	projectListQuerySchema,
	reasonSchema,
	updateProjectSchema,
} from '../contracts/project.contract';
import {
	projectBastDraftSchema,
	projectBastRowSchema,
	projectBastSchema,
	projectCostSchema,
	projectDetailSchema,
	projectEvidenceSchema,
	projectRecordSchema,
	projectSalesSummarySchema,
	projectSiteVisitAdminSchema,
	projectSiteVisitProjectSchema,
	projectSiteVisitSchema,
	projectStaffSchema,
	projectStatsSchema,
	projectViewSchema,
} from '../contracts/project-response.contract';
import type { TProjectStats } from '../contracts/project.repository.interface';
import type { TBastDraft } from '../services/handover.service';
import type { ProjectService, TProjectContext, TProjectDetail, TProjectSalesSummary, TProjectView } from '../services/project.service';
import type { TSiteAttendanceAdminView } from '../services/site-attendance.service';
import type { TBastRow } from '../contracts/handover.repository.interface';
import type {
	THandoverSelect,
	TCostSelect,
	TEvidenceSelect,
	TProjectSelect,
	TSiteAttendanceSelect,
} from '@drizzle/schemas/project.schema';

/** Drift guard: a column or field added to what a service returns fails the type check until it is documented. */
export type TProjectDocs = [
	AssertDoc<DocFits<TProjectView, typeof projectViewSchema>>,
	AssertDoc<DocFits<TProjectSelect, typeof projectRecordSchema>>,
	AssertDoc<DocFits<TProjectDetail, typeof projectDetailSchema>>,
	AssertDoc<DocFits<TProjectSalesSummary, typeof projectSalesSummarySchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<ProjectService['staff']>>, typeof projectStaffSchema>>,
	AssertDoc<DocFits<TProjectStats, typeof projectStatsSchema>>,
	AssertDoc<DocFits<TEvidenceSelect, typeof projectEvidenceSchema>>,
	AssertDoc<DocFits<TCostSelect, typeof projectCostSchema>>,
	AssertDoc<DocFits<THandoverSelect, typeof projectBastSchema>>,
	AssertDoc<DocFits<TBastRow, typeof projectBastRowSchema>>,
	AssertDoc<DocFits<TBastDraft, typeof projectBastDraftSchema>>,
	AssertDoc<DocFits<TSiteAttendanceAdminView, typeof projectSiteVisitAdminSchema>>,
	AssertDoc<DocFits<TSiteAttendanceSelect, typeof projectSiteVisitSchema>>,
	AssertDoc<DocFits<TProjectSiteView, typeof projectSiteSchema>>,
];

/** Who sees which project (`projectContextFor`), repeated by every route that reads one. */
const VISIBILITY =
	'A caller holding none of `project:assign`, `project:read_cost`, `project:export` or `service_ticket:assign` only sees the projects they lead or hold a live task in: any other project answers 404.';

/**
 * REST controller for projects (`/projects`, M07, ADR-0011 step 6a).
 *
 * @remarks
 * Reading needs `project:read` (record visibility in the service); projects
 * are created only by the Sale module with their sales order (BE-3-6, no
 * `POST /projects`); header, stage, kind and PIC `project:update`; closing and
 * cancelling `project:close`; tasks live in the task module (`/tasks`,
 * ADR-0035); evidence `task:update`;
 * costs `project:read_cost` + `project:update`.
 */
export class ProjectController {
	static plugin() {
		const service = container.resolve(PROJECT_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);

		const handover = container.resolve(HANDOVER_SERVICE_TOKEN);
		const siteAttendance = container.resolve(SITE_ATTENDANCE_SERVICE_TOKEN);
		const mealAllowance = container.resolve(MEAL_ALLOWANCE_SERVICE_TOKEN);
		const sites = container.resolve(PROJECT_SITE_SERVICE_TOKEN);
		const site = (params: unknown) => projectSiteParamSchema.parse(params);
		const context = (erp: ErpContext): Promise<TProjectContext> => projectContextFor(permissions, erp);
		const id = (params: unknown) => projectIdParamSchema.parse(params).id;
		const child = (params: unknown) => projectChildParamSchema.parse(params);

		return domainPlugin({ name: 'projects', prefix: '/projects', tags: ['Projects'], guards: 'erp' })
			.get('', async ({ query, erp }) => okPaginated(await service.list(await context(erp), projectListQuerySchema.parse(query))), {
				erp: { permission: ['project:read'] },
				detail: routeDoc({
					summary: 'List projects',
					description: `Paginated projects visible to the caller, newest first, each with its person in charge. Filter by status, stage, customer or free text. ${VISIBILITY}`,
					permission: ['project:read'],
					query: projectListQuerySchema,
					response: projectViewSchema,
					paginated: true,
				}),
			})
			.get('/staff', async ({ erp }) => ok(await service.staff(await context(erp))), {
				erp: { permission: ['project:read'] },
				detail: routeDoc({
					summary: 'List who can lead projects and who can work tasks',
					description:
						'Members of the organization who may be a person in charge (`project:update`) and those who may be assigned tasks (`task:update`), plus every active employee with a login (office, field, freelance) with placement and employment type. Feeds the PIC and assignee pickers.',
					permission: ['project:read'],
					response: projectStaffSchema,
				}),
			})
			.get('/stats', async ({ erp }) => ok(await service.stats(await context(erp))), {
				erp: { permission: ['project:read'] },
				detail: routeDoc({
					summary: 'Project counts for the dashboard',
					description: `Counts of active, closed and cancelled projects, the overdue ones (active with a target end date before today, Asia/Jakarta) and active projects per stage. ${VISIBILITY} The aggregate never counts a project the list would hide.`,
					permission: ['project:read'],
					response: projectStatsSchema,
				}),
			})
			// PK-9 (KL 6.4): every site visit for the owner and HR, before `/:id`.
			.get(
				'/site-attendance',
				async ({ query, erp }) =>
					okPaginated(
						await siteAttendance.listForOrganization(erp.organizationId, siteAttendanceAdminListQuerySchema.parse(query)),
					),
				{
					erp: { permission: ['attendance:read'] },
					detail: routeDoc({
						summary: 'List the site visits of the organization',
						description:
							'Every field check-in of the active organization, newest first, filtered by business-date range, person, project and status (the owner and HR screen). Each row carries a presigned selfie link (10 minutes), the employee name and code and the project code and title.',
						permission: ['attendance:read'],
						query: siteAttendanceAdminListQuerySchema,
						response: projectSiteVisitAdminSchema,
						paginated: true,
					}),
				},
			)
			// U-19: before `/:id`, so `site-attendance` is never read as an id.
			.get('/site-attendance/projects', async ({ erp }) => ok(await siteAttendance.visitedProjects(erp.organizationId)), {
				erp: { permission: ['attendance:read'] },
				detail: routeDoc({
					summary: 'List the projects that have site visits',
					description:
						'U-19: the project filter of the site-visit screen: every project of the active organization with at least one site visit, by code, with only id, code and title. Rides `attendance:read` like the visit list, so HR needs no `project:read`.',
					permission: ['attendance:read'],
					response: projectSiteVisitProjectSchema,
				}),
			})
			.get('/:id', async ({ params, erp }) => ok(await service.get(await context(erp), id(params))), {
				erp: { permission: ['project:read'] },
				detail: routeDoc({
					summary: 'Get a project',
					description: `One project with its tasks, evidence files (presigned links, 10 minutes), which closing evidence exists and whether it can be closed. The cost summary (direct costs, shipped materials, totals per category and person) is included only for callers holding \`project:read_cost\`; otherwise \`costs\` is null. ${VISIBILITY}`,
					permission: ['project:read'],
					params: projectIdParamSchema,
					response: projectDetailSchema,
					errors: { 404: 'The project does not exist or is not visible to the caller (`projects.notFound`)' },
				}),
			})
			.get(
				'/:id/sales-summary',
				async ({ params, erp }) => {
					const roles = erp.member.role.split(',').map((role: string) => role.trim());
					const canSeeMoney = await permissions.hasPermission(erp.organizationId, roles, { invoice: ['read'] });
					return ok(await service.salesSummary(await context(erp), id(params), canSeeMoney));
				},
				{
					erp: { permission: ['project:read'] },
					detail: routeDoc({
						summary: 'Get the sales documents of a project',
						description: `BE-3-6: the lead, every live order of the project (the creating order first, then renewals and add-ons by date) with its SPH, the invoices with paid and outstanding, the down payments and receipts, the delivery notes (with the warehouse name) and the returns, plus totals. Every money field (order total, invoice amounts, receipts, totals) is null for a caller without \`invoice:read\`. ${VISIBILITY}`,
						permission: ['project:read'],
						params: projectIdParamSchema,
						response: projectSalesSummarySchema,
						errors: { 404: 'The project does not exist or is not visible to the caller (`projects.notFound`)' },
					}),
				},
			)
			.put('/:id', async ({ params, body, erp }) => ok(await service.update(await context(erp), id(params), updateProjectSchema.parse(body))), {
				erp: { permission: ['project:update'] },
				detail: routeDoc({
					summary: 'Update a project',
					description:
						'Replaces the person in charge (null = not assigned yet), target dates, stage and notes of an active project; changes its kind when `kind` is given, its attendance radius when `attendanceRadiusMeters` is given (integer metres, 1 to 10000; sites with their own radius keep it) and its installation period when `installationStartedAt` / `installationFinishedAt` are given (null clears). Entering the `installation` stage with no start sets the start to now; leaving it for a later stage with no finish sets the finish to now. Whenever the period changes it is copied to the product units delivered on the project\'s orders, except unit values edited by hand. The stage must be one of the stages of the kind (`without_installation`: preparation, delivery, handover). The `warranty` stage is reached only by closing, so asking for it stores `handover`. A project becomes `with_installation` any time before closing; it goes back to `without_installation` only while it has no installation, function-test or training evidence and is at preparation, delivery or handover. A closed or cancelled project does not change.',
					permission: ['project:update'],
					params: projectIdParamSchema,
					body: updateProjectSchema,
					response: projectRecordSchema,
					errors: {
						404: 'The project does not exist or is not visible to the caller (`projects.notFound`)',
						422: 'The project is closed or cancelled (`projects.notActive`), the person in charge cannot lead projects (`projects.staff.pic`), the target end date is before the start date (`projects.dates`), the radius is out of bounds (`projects.radius`), the installation would finish before it starts (`projects.installationPeriod`), the stage is not used by the kind (`projects.stageNotForKind`) or the project cannot go back to `without_installation` (`projects.kindChangeBlocked`)',
					},
				}),
			})
			// DB-3-3 / BE-3-3: the site locations of a project.
			.get('/:id/sites', async ({ params, erp }) => ok(await sites.list(await context(erp), id(params))), {
				erp: { permission: ['project:read'] },
				detail: routeDoc({
					summary: 'List the sites of a project',
					description: `Every site of the project (active and inactive), oldest first, each with its address and map point, its own radius (\`radiusMeters\`, null = follows the project radius), the effective radius used at check-in and whether it is the default site. ${VISIBILITY}`,
					permission: ['project:read'],
					params: projectIdParamSchema,
					response: z.array(projectSiteSchema),
					errors: { 404: 'The project does not exist or is not visible to the caller (`projects.notFound`)' },
				}),
			})
			.post(
				'/:id/sites',
				async ({ params, body, erp, status }) =>
					status(201, created(await sites.create(await context(erp), id(params), createProjectSiteSchema.parse(body)))),
				{
					erp: { permission: ['project:update'] },
					detail: routeDoc({
						summary: 'Add a site to a project',
						description:
							'Adds a site with its address and map point (required: check-in measures against it) to an active project, in one transaction: a shared `location.addresses` row (owner `project`, tag `site`) and the site row. `radiusMeters` omitted or null = the site follows the project radius; it is never copied from the project. The first site of a project, or one sent with `isDefault: true`, becomes the default site.',
						permission: ['project:update'],
						params: projectIdParamSchema,
						body: createProjectSiteSchema,
						response: projectSiteSchema,
						status: 201,
						errors: {
							404: 'The project does not exist or is not visible to the caller (`projects.notFound`)',
							422: 'The project is closed or cancelled (`projects.notActive`), the radius is out of bounds (`projects.radius`), or the address is invalid (`location.*`)',
						},
					}),
				},
			)
			.patch(
				'/:id/sites/:siteId',
				async ({ params, body, erp }) => {
					const { id: projectId, siteId } = site(params);
					return ok(await sites.update(await context(erp), projectId, siteId, updateProjectSiteSchema.parse(body)));
				},
				{
					erp: { permission: ['project:update'] },
					detail: routeDoc({
						summary: 'Update a project site',
						description:
							'Changes the fields sent: label, address, map point (latitude and longitude together; a site keeps its point), own radius (null clears it so the site follows the project radius again) and the active flag (inactive sites are not measured at check-in).',
						permission: ['project:update'],
						params: projectSiteParamSchema,
						body: updateProjectSiteSchema,
						response: projectSiteSchema,
						errors: {
							404: 'The project is not visible to the caller (`projects.notFound`) or the site is not part of it (`projects.siteNotFound`)',
							422: 'The project is closed or cancelled (`projects.notActive`), the radius is out of bounds (`projects.radius`), or the address is invalid (`location.*`)',
						},
					}),
				},
			)
			.delete(
				'/:id/sites/:siteId',
				async ({ params, erp }) => {
					const { id: projectId, siteId } = site(params);
					return ok(await sites.remove(await context(erp), projectId, siteId));
				},
				{
					erp: { permission: ['project:update'] },
					detail: routeDoc({
						summary: 'Remove a project site',
						description: 'Soft-deletes the site and its address and returns the removed site. Past site visits keep their site.',
						permission: ['project:update'],
						params: projectSiteParamSchema,
						response: projectSiteSchema,
						errors: {
							404: 'The project is not visible to the caller (`projects.notFound`) or the site is not part of it (`projects.siteNotFound`)',
							422: 'The project is closed or cancelled (`projects.notActive`)',
						},
					}),
				},
			)
			.post(
				'/:id/sites/:siteId/default',
				async ({ params, erp }) => {
					const { id: projectId, siteId } = site(params);
					return ok(await sites.setDefault(await context(erp), projectId, siteId));
				},
				{
					erp: { permission: ['project:update'] },
					detail: routeDoc({
						summary: 'Make a site the default site',
						description: "Marks the site as the project's default site (its address gets the `default` tag; the previous default loses it). The default site names the project location on documents.",
						permission: ['project:update'],
						params: projectSiteParamSchema,
						response: projectSiteSchema,
						errors: {
							404: 'The project is not visible to the caller (`projects.notFound`) or the site is not part of it (`projects.siteNotFound`)',
							422: 'The project is closed or cancelled (`projects.notActive`) or the site has no address yet (`projects.siteAddress`)',
						},
					}),
				},
			)
			.post('/:id/close', async ({ params, erp }) => ok(await service.close(await context(erp), id(params))), {
				erp: { permission: ['project:close'] },
				detail: routeDoc({
					summary: 'Close a project',
					description:
						'Moves an active project to `closed` at the `warranty` stage, stamping who closed it and when. Closing needs a person in charge and the evidence of the project kind: `testing`, `training` and `bast` for `with_installation`, `bast` only for `without_installation` (see `requiredEvidence` and `evidenceComplete` of the project).',
					permission: ['project:close'],
					params: projectIdParamSchema,
					response: projectRecordSchema,
					errors: {
						404: 'The project does not exist or is not visible to the caller (`projects.notFound`)',
						422: 'The project is not active (`projects.notActive`), has no person in charge (`projects.picRequired`) or closing evidence is missing (`projects.evidenceMissing`; the message lists the missing kinds)',
					},
				}),
			})
			.post(
				'/:id/cancel',
				async ({ params, body, erp }) => ok(await service.cancel(await context(erp), id(params), reasonSchema.parse(body).reason)),
				{
					erp: { permission: ['project:close'] },
					detail: routeDoc({
						summary: 'Cancel a project',
						description:
							'Moves an active project to `cancelled` with a reason. The deal is freed: it can start a new project, and the sales order is no longer blocked from cancellation by this project.',
						permission: ['project:close'],
						params: projectIdParamSchema,
						body: reasonSchema,
						response: projectRecordSchema,
						errors: {
							404: 'The project does not exist or is not visible to the caller (`projects.notFound`)',
							422: 'The project is already closed or cancelled (`projects.notActive`)',
						},
					}),
				},
			)
			.get(
				'/basts',
				async ({ query, erp }) => okPaginated(await handover.listAll(await context(erp), bastListQuerySchema.parse(query))),
				{
					erp: { permission: ['project:read'] },
					detail: routeDoc({
						summary: 'List the BASTs of all projects',
						description: `Paginated BASTs (handover documents) across the projects visible to the caller, with the project code and customer. ${VISIBILITY}`,
						permission: ['project:read'],
						query: bastListQuerySchema,
						response: projectBastRowSchema,
						paginated: true,
					}),
				},
			)
			.get('/:id/basts', async ({ params, erp }) => ok(await handover.list(await context(erp), id(params))), {
				erp: { permission: ['project:read'] },
				detail: routeDoc({
					summary: 'List the BASTs of a project',
					description: `Every BAST of one project, cancelled ones included, newest first. ${VISIBILITY}`,
					permission: ['project:read'],
					params: projectIdParamSchema,
					response: z.array(projectBastSchema),
					errors: { 404: 'The project does not exist or is not visible to the caller (`projects.notFound`)' },
				}),
			})
			.get('/:id/basts/draft', async ({ params, erp }) => ok(await handover.draft(await context(erp), id(params))), {
				erp: { permission: ['project:update'] },
				detail: routeDoc({
					summary: 'Prefill a new BAST',
					description:
						'Returns the fields of a new BAST without saving anything: the customer as first party (attention from the order), the company legal name and the person in charge as second party, one item per order line and the default scope. Nothing is written.',
					permission: ['project:update'],
					params: projectIdParamSchema,
					response: projectBastDraftSchema,
					errors: { 404: 'The project does not exist or is not visible to the caller (`projects.notFound`)' },
				}),
			})
			.get(
				'/:id/basts/:handoverId',
				async ({ params, erp }) => {
					const { id: projectId, handoverId } = bastParamSchema.parse(params);
					return ok(await handover.get(await context(erp), projectId, handoverId));
				},
				{
					erp: { permission: ['project:read'] },
					detail: routeDoc({
						summary: 'Get a BAST',
						description: `One BAST of a project (a cancelled one is still returned). ${VISIBILITY}`,
						permission: ['project:read'],
						params: bastParamSchema,
						response: projectBastSchema,
						errors: {
							404: 'The project is not visible to the caller (`projects.notFound`) or the BAST is not part of it (`projects.bastNotFound`)',
						},
					}),
				},
			)
			.post(
				'/:id/basts',
				async ({ params, body, erp, status }) =>
					status(201, created(await handover.create(await context(erp), id(params), bastBodySchema.parse(body)))),
				{
					erp: { permission: ['project:update'] },
					detail: routeDoc({
						summary: 'Issue a BAST',
						description:
							'Issues a BAST (Berita Acara Serah Terima) for an active project with status `issued`. The BAST number is taken from the BAST date, and the document is entered into the document registry, all in one transaction. A project may have several BASTs.',
						permission: ['project:update'],
						params: projectIdParamSchema,
						body: bastBodySchema,
						response: projectBastSchema,
						status: 201,
						errors: {
							404: 'The project does not exist or is not visible to the caller (`projects.notFound`)',
							422: 'The project is closed or cancelled (`projects.notActive`)',
						},
					}),
				},
			)
			.put(
				'/:id/basts/:handoverId',
				async ({ params, body, erp }) => {
					const { id: projectId, handoverId } = bastParamSchema.parse(params);
					return ok(await handover.update(await context(erp), projectId, handoverId, bastBodySchema.parse(body)));
				},
				{
					erp: { permission: ['project:update'] },
					detail: routeDoc({
						summary: 'Edit a BAST',
						description:
							'Replaces the content of an issued BAST while the project is active. The number and status do not change; a cancelled BAST cannot be edited.',
						permission: ['project:update'],
						params: bastParamSchema,
						body: bastBodySchema,
						response: projectBastSchema,
						errors: {
							404: 'The project is not visible to the caller (`projects.notFound`) or the BAST is missing, not part of it or cancelled (`projects.bastNotFound`)',
							422: 'The project is closed or cancelled (`projects.notActive`)',
						},
					}),
				},
			)
			.post(
				'/:id/basts/:handoverId/cancel',
				async ({ params, erp }) => {
					const { id: projectId, handoverId } = bastParamSchema.parse(params);
					return ok(await handover.cancel(await context(erp), projectId, handoverId));
				},
				{
					erp: { permission: ['project:update'] },
					detail: routeDoc({
						summary: 'Cancel a BAST',
						description:
							'Moves an issued BAST to `cancelled` (a wrong BAST is cancelled, never deleted) while the project is active, and marks its entry in the document registry as void.',
						permission: ['project:update'],
						params: bastParamSchema,
						response: projectBastSchema,
						errors: {
							404: 'The project is not visible to the caller (`projects.notFound`) or the BAST is missing, not part of it or already cancelled (`projects.bastNotFound`)',
							422: 'The project is closed or cancelled (`projects.notActive`)',
						},
					}),
				},
			)
			.post(
				'/:id/evidence',
				async ({ params, body, erp, status }) =>
					status(201, created(await service.addEvidence(await context(erp), id(params), evidenceUploadSchema.parse(body)))),
				{
					erp: { permission: ['task:update'] },
					detail: routeDoc({
						summary: 'Upload an evidence file',
						description:
							'Stores a photo or document as evidence of an active project (`multipart/form-data`). The type is detected from the file content (JPG, PNG, WebP or PDF), not from its name. Closing the project needs evidence of kinds `testing`, `training` and `bast`.',
						permission: ['task:update'],
						params: projectIdParamSchema,
						upload: { field: 'file', description: 'JPG, PNG, WebP or PDF, at most 15 MB', fields: evidenceUploadFieldsSchema },
						response: projectEvidenceSchema,
						status: 201,
						errors: {
							404: 'The project is not visible to the caller (`projects.notFound`) or the given task is not part of it (`projects.childNotFound.task`)',
							413: 'The file is larger than 15 MB (`projects.file.size`)',
							422: 'The project is closed or cancelled (`projects.notActive`), the file is empty (`projects.file.empty`) or not a JPG, PNG, WebP or PDF (`projects.file.type`)',
						},
					}),
				},
			)
			.delete(
				'/:id/evidence/:childId',
				async ({ params, erp }) => {
					const { id: projectId, childId } = child(params);
					return ok(await service.removeEvidence(await context(erp), projectId, childId));
				},
				{
					erp: { permission: ['task:update'] },
					detail: routeDoc({
						summary: 'Remove an evidence file',
						description:
							'Removes (soft) an evidence file of an active project and returns it. The uploader may remove their own file; anyone else needs `project:update`.',
						permission: ['task:update'],
						params: projectChildParamSchema,
						response: projectEvidenceSchema,
						errors: {
							403: 'The caller did not upload the file and lacks `project:update` (`projects.forbidden.evidence`)',
							404: 'The project is not visible to the caller (`projects.notFound`) or the file is not part of it (`projects.childNotFound.evidence`)',
							422: 'The project is closed or cancelled (`projects.notActive`)',
						},
					}),
				},
			)
			.post(
				'/:id/costs',
				async ({ params, body, erp, status }) =>
					status(201, created(await service.addCost(await context(erp), id(params), costBodySchema.parse(body)))),
				{
					erp: { permission: ['project:read_cost', 'project:update'] },
					detail: routeDoc({
						summary: 'Record a direct cost',
						description:
							'Records a direct cost of an active project (`multipart/form-data`; the receipt `nota` is optional, JPG, PNG, WebP or PDF up to 15 MB). The cost counts against the project budget (a blocking budget refuses it) and posts a journal in the same transaction: debit project COGS by cost category, credit claims payable (`employee_claim`) or cash/bank (`petty_cash`, `bank`). `labor` is not accepted here; it comes only from a freelance wage. `transportKind` only goes with category `transport`.',
						permission: ['project:read_cost', 'project:update'],
						params: projectIdParamSchema,
						upload: { field: 'receipt', description: 'Optional receipt: JPG, PNG, WebP or PDF, at most 15 MB (may be left out)', fields: costFormFieldsSchema, optional: true },
						response: projectCostSchema,
						status: 201,
						errors: {
							404: 'The project does not exist or is not visible to the caller (`projects.notFound`)',
							413: 'The receipt is larger than 15 MB (`projects.file.size`)',
							422: 'The project is closed or cancelled (`projects.notActive`), the employee was not found (`projects.costEmployee`), the receipt is empty or of another type (`projects.file.*`) or a blocking budget would be exceeded (`accounting.budgetExceeded`)',
						},
					}),
				},
			)
			.post(
				'/:id/costs/:childId/void',
				async ({ params, body, erp }) => {
					const { id: projectId, childId } = child(params);
					return ok(await service.voidCost(await context(erp), projectId, childId, reasonSchema.parse(body).reason));
				},
				{
					erp: { permission: ['project:read_cost', 'project:update'] },
					detail: routeDoc({
						summary: 'Void a direct cost',
						description:
							'Voids a valid cost of an active project with a reason and reverses its journal in the same transaction (costs recorded before journal posting have none). The row is kept, marked voided. A freelance-wage cost and a travel cost Finance recorded from a settlement or claim cannot be voided here.',
						permission: ['project:read_cost', 'project:update'],
						params: projectChildParamSchema,
						body: reasonSchema,
						response: projectCostSchema,
						errors: {
							404: 'The project is not visible to the caller (`projects.notFound`) or the cost is not part of it (`projects.childNotFound.cost`)',
							422: 'The project is not active (`projects.notActive`), the cost is already voided (`projects.costVoided`), it is a freelance wage cost (`projects.costLabor`) or a Finance travel cost (`projects.costFinanceSource`)',
						},
					}),
				},
			)
			// B-48 (BP-2): the owner or a project manager corrects the meal zone of a field day.
			.patch(
				'/:id/site-attendance/:childId/meal-zone',
				async ({ params, body, erp }) => {
					const { id: projectId, childId } = child(params);
					await service.require(await context(erp), projectId);
					return ok(await mealAllowance.setZone(projectId, childId, siteVisitMealZoneSchema.parse(body).mealZone));
				},
				{
					erp: { permission: ['project:read_cost', 'project:assign'] },
					detail: routeDoc({
						summary: 'Correct the meal zone of a site visit',
						description:
							'Sets a verified site visit of the project to in town or out of town for the daily meal allowance (B-48, BP-2). The employee picks the zone at check-in; this is the correction by the owner or a project manager. Visits stored before the zone existed are unmarked and count only once marked. Allowed on closed projects too (the allowance is a read-time figure).',
						permission: ['project:read_cost', 'project:assign'],
						params: projectChildParamSchema,
						body: siteVisitMealZoneSchema,
						response: projectSiteVisitSchema,
						errors: {
							404: 'The project is not visible to the caller, or the visit is not a verified visit of this project (`projects.notFound`)',
						},
					}),
				},
			);
	}
}
