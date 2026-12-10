import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { PORTAL_PROJECT_SERVICE_TOKEN, SITE_ATTENDANCE_SERVICE_TOKEN } from '../constants/di';
import type { TPortalActor, TSiteAttendanceView } from '../services/site-attendance.service';
import type { PortalProjectService } from '../services/portal-project.service';
import {
	evidenceUploadFieldsSchema,
	evidenceUploadSchema,
	projectChildParamSchema,
	projectIdParamSchema,
	projectListQuerySchema,
} from '../contracts/project.contract';
import {
	siteAttendanceIdParamSchema,
	siteAttendanceListQuerySchema,
	siteCheckInFieldsSchema,
	siteCheckInSchema,
	siteCheckOutSchema,
} from '../contracts/site-attendance.contract';
import { projectEvidenceSchema, projectStaffSchema } from '../contracts/project-response.contract';
import {
	fieldPortalProjectDetailSchema,
	fieldPortalProjectSchema,
	fieldPortalSiteVisitSchema,
} from '../contracts/portal-project-response.contract';
import { portalProjectSiteSchema, type TPortalProjectSite } from '../contracts/project-site.contract';
import { z } from 'zod';
import type { EmployeePortalContext } from '@authorization/employee-portal-guard';

/** Drift guard: a column or field added to what a service returns fails the type check until it is documented. */
export type TPortalProjectDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<PortalProjectService['list']>>['data'][number], typeof fieldPortalProjectSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<PortalProjectService['get']>>, typeof fieldPortalProjectDetailSchema>>,
	AssertDoc<DocFits<TSiteAttendanceView, typeof fieldPortalSiteVisitSchema>>,
	AssertDoc<DocFits<TPortalProjectSite, typeof portalProjectSiteSchema>>,
];

/** Who may call a portal route at all (the `employee-portal` guard). */
const WHO =
	'Any employee with a live employee record in the active organization may call it (a user holding the `admin`, `investor` or `customer` app role is refused with 403).';
/** The record-level rule of the project routes. */
const INVOLVED = 'The project must be one the caller leads (PIC) or holds a live task in: any other project answers 404.';
const NOT_VISIBLE = 'The project does not exist or the caller is neither its PIC nor holds a live task in it (`projects.notFound`)';
const NOT_ACTIVE = 'The project is closed or cancelled (`projects.notActive`)';
const NOT_PIC = 'The caller is not the project person in charge (`projects.forbidden.pic`)';

/**
 * Employee portal project routes (`/projects/me/*`, Phase B).
 *
 * @remarks
 * Mounted behind the `employee-portal` guard: every handler derives the actor
 * from `ctx.erp.employee` and `ctx.erp.session.user.id`, so no route carries an
 * `employeeId`. Visibility and PIC rights are record-level facts resolved in
 * the services (involved in the project / `pic_user_id`), not organization
 * permissions.
 *
 * Route order matters: the static `/projects/me/...` paths are mounted as their
 * own plugin so the admin `/projects/:id` routes cannot swallow them.
 */
export class PortalProjectController {
	static plugin() {
		const projects = container.resolve(PORTAL_PROJECT_SERVICE_TOKEN);
		const attendance = container.resolve(SITE_ATTENDANCE_SERVICE_TOKEN);
		const actorOf = (erp: EmployeePortalContext): TPortalActor => ({
			employeeId: erp.employee.id,
			userId: erp.session.user.id,
			fullName: erp.employee.fullName,
			organizationId: erp.organizationId,
		});
		const id = (params: unknown) => projectIdParamSchema.parse(params).id;
		const child = (params: unknown) => projectChildParamSchema.parse(params);

		return domainPlugin({
			name: 'projects-employee-portal',
			prefix: '/projects/me',
			tags: ['Projects'],
			guards: 'employee-portal',
		})
			.get('/staff', async ({ erp }) => ok(await projects.staff(actorOf(erp))), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'List who can lead projects and who can work tasks',
					description: `Organization members who may be a person in charge or be assigned a task, plus every active employee with a login: the assignee picker of the portal. The same list the admin screen shows. ${WHO}`,
					response: projectStaffSchema,
				}),
			})
			.get('/projects', async ({ query, erp }) => okPaginated(await projects.list(actorOf(erp), projectListQuerySchema.parse(query))), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'List my projects',
					description: `Paginated projects the caller is the PIC of or has a live task in, newest first, each with \`isPic\`. Never the organization-wide list, whatever project permissions the caller holds. ${WHO}`,
					query: projectListQuerySchema,
					response: fieldPortalProjectSchema,
					paginated: true,
				}),
			})
			.get('/projects/:id', async ({ params, erp }) => ok(await projects.get(actorOf(erp), id(params))), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'Get one of my projects',
					description: `Project detail with tasks, evidence files (presigned links, 10 minutes) and the closing checklist, plus \`isPic\`. Costs are never returned in the portal (\`costs\` is null). ${WHO} ${INVOLVED}`,
					params: projectIdParamSchema,
					response: fieldPortalProjectDetailSchema,
					errors: { 404: NOT_VISIBLE },
				}),
			})
			.post(
				'/projects/:id/evidence',
				async ({ params, body, erp, status }) =>
					status(201, created(await projects.addEvidence(actorOf(erp), id(params), evidenceUploadSchema.parse(body)))),
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'Upload evidence',
						description: `Stores a photo or document as evidence of an active project (\`multipart/form-data\`; the type is detected from the content). ${WHO} The project person in charge may attach evidence to the project or any task; anyone else only to a task assigned to them (\`taskId\` is then required).`,
						params: projectIdParamSchema,
						upload: { field: 'file', description: 'JPG, PNG, WebP or PDF, at most 15 MB', fields: evidenceUploadFieldsSchema },
						response: projectEvidenceSchema,
						status: 201,
						errors: {
							403: 'A non-PIC caller gave no task or a task that is not assigned to them (`projects.forbidden.evidence`)',
							404: `${NOT_VISIBLE} or the given task is not part of it (\`projects.childNotFound.task\`)`,
							413: 'The file is larger than 15 MB (`projects.file.size`)',
							422: `${NOT_ACTIVE}, the file is empty (\`projects.file.empty\`) or not a JPG, PNG, WebP or PDF (\`projects.file.type\`)`,
						},
					}),
				},
			)
			.delete(
				'/projects/:id/evidence/:childId',
				async ({ params, erp }) => {
					const { id: projectId, childId } = child(params);
					return ok(await projects.removeEvidence(actorOf(erp), projectId, childId));
				},
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'Remove evidence',
						description: `Removes (soft) an evidence file of an active project and returns it. ${WHO} The uploader may remove their own file; the project person in charge any file.`,
						params: projectChildParamSchema,
						response: projectEvidenceSchema,
						errors: {
							403: 'The caller did not upload the file and is not the PIC (`projects.forbidden.evidence`)',
							404: `${NOT_VISIBLE} or the file is not part of it (\`projects.childNotFound.evidence\`)`,
							422: NOT_ACTIVE,
						},
					}),
				},
			)
			.get('/site-attendance', async ({ query, erp }) => okPaginated(await attendance.listMine(actorOf(erp), siteAttendanceListQuerySchema.parse(query))), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'List my site visits',
					description: `The caller's own site check-ins, newest first, with a presigned selfie link (10 minutes). Filter by project, month and status. ${WHO}`,
					query: siteAttendanceListQuerySchema,
					response: fieldPortalSiteVisitSchema,
					paginated: true,
				}),
			})
			// BE-3-3: replaces `/site-attendance/radius` (no alias).
			.get('/:id/sites', async ({ params, erp }) => ok(await attendance.sitesFor(actorOf(erp), id(params))), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'List the sites of one of my projects',
					description: `The active sites of a project that have a map point, each with its label, point and effective check-in radius in metres (the site radius, else the project radius; default 50 m). The phone shows them on the map and names the nearest one; the server still decides at check-in. When the list is empty a check-in is accepted and flagged for review (no site point). ${WHO} ${INVOLVED}`,
					params: projectIdParamSchema,
					response: z.array(portalProjectSiteSchema),
					errors: { 404: NOT_VISIBLE },
				}),
			})
			.get(
				'/projects/:id/site-attendance',
				async ({ params, query, erp }) =>
					okPaginated(await attendance.listProject(actorOf(erp), id(params), siteAttendanceListQuerySchema.parse(query))),
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'List everyone\'s site visits on a project (PIC only)',
						description: `Every employee's check-ins on one project, newest first. ${WHO} Only the project person in charge may call it.`,
						params: projectIdParamSchema,
						query: siteAttendanceListQuerySchema,
						response: fieldPortalSiteVisitSchema,
						paginated: true,
						errors: { 403: NOT_PIC, 404: NOT_VISIBLE },
					}),
				},
			)
			.post('/site-attendance/check-in', async ({ body, erp, status }) =>
				status(201, created(await attendance.checkIn(actorOf(erp), siteCheckInSchema.parse(body)))),
			{
				employeePortal: {},
				detail: routeDoc({
					summary: 'Check in at a project site',
					description: `Records the caller's arrival on an active project (\`multipart/form-data\`). The server stamps the time and measures the distance to every active site of the project that has a map point with PostGIS, each against its effective radius (the site radius, else the project radius). The nearest site whose radius contains the phone is recorded (\`siteId\`) with its distance and radius; outside every radius the visit is refused and nothing is stored. A project with no active site point accepts the visit with \`noSitePoint: true\` (no site, distance or radius) for review. The selfie is mandatory. One check-in per employee, project and day. The project's PIC is notified (unless it is the caller). ${WHO} ${INVOLVED}`,
					upload: { field: 'selfie', description: 'Mandatory selfie: JPG, PNG or WebP, at most 5 MB', fields: siteCheckInFieldsSchema },
					response: fieldPortalSiteVisitSchema,
					status: 201,
					errors: {
						404: NOT_VISIBLE,
						409: 'The caller already checked in on this project today (`projects.siteAttendance.alreadyCheckedIn`)',
						413: 'The selfie is larger than 5 MB (`projects.selfie.size`)',
						422: `${NOT_ACTIVE}; the phone is outside the radius of every site (\`projects.siteAttendance.outOfRange.checkIn\`, naming the nearest site, the distance and its radius); the selfie is missing, empty or not a JPG, PNG or WebP (\`projects.selfie.*\`)`,
					},
				}),
			})
			.post(
				'/site-attendance/:id/check-out',
				async ({ params, body, erp }) => {
					const { id: attendanceId } = siteAttendanceIdParamSchema.parse(params);
					return ok(await attendance.checkOut(actorOf(erp), attendanceId, siteCheckOutSchema.parse(body)));
				},
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'Check out of a project site',
						description: `Closes the caller's own open visit. The check-out point is measured against the check-in site with its effective radius in force now (against every active site when that site is gone or has no point any more); outside it the check-out is refused and the visit stays open. A visit recorded without a site point is not measured. ${WHO} Another employee's visit answers 404.`,
						params: siteAttendanceIdParamSchema,
						body: siteCheckOutSchema,
						response: fieldPortalSiteVisitSchema,
						errors: {
							404: 'The visit does not exist or is not the caller\'s (`projects.notFound`)',
							409: 'The visit is already checked out (`projects.siteAttendance.alreadyCheckedOut`)',
							422: 'The phone is outside the radius of the check-in site (`projects.siteAttendance.outOfRange.checkOut`)',
						},
					}),
				},
			);
	}
}
