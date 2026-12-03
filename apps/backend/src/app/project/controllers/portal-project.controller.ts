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
	taskBodySchema,
	taskStatusSchema,
} from '../contracts/project.contract';
import {
	siteAttendanceIdParamSchema,
	siteAttendanceListQuerySchema,
	siteCheckInFieldsSchema,
	siteCheckInSchema,
	siteCheckOutSchema,
} from '../contracts/site-attendance.contract';
import { projectEvidenceSchema, projectStaffSchema, projectTaskSchema } from '../contracts/project-response.contract';
import {
	fieldPortalProjectDetailSchema,
	fieldPortalProjectSchema,
	fieldPortalRadiusSchema,
	fieldPortalSiteVisitSchema,
} from '../contracts/portal-project-response.contract';
import type { EmployeePortalContext } from '@authorization/employee-portal-guard';

/** Drift guard: a column or field added to what a service returns fails the type check until it is documented. */
export type TPortalProjectDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<PortalProjectService['list']>>['data'][number], typeof fieldPortalProjectSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<PortalProjectService['get']>>, typeof fieldPortalProjectDetailSchema>>,
	AssertDoc<DocFits<TSiteAttendanceView, typeof fieldPortalSiteVisitSchema>>,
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
				'/projects/:id/tasks',
				async ({ params, body, erp, status }) =>
					status(201, created(await projects.addTask(actorOf(erp), id(params), taskBodySchema.parse(body)))),
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'Add a task (PIC only)',
						description: `Adds a task to an active project; the assignee is notified unless it is the caller. ${WHO} Only the project person in charge may add tasks.`,
						params: projectIdParamSchema,
						body: taskBodySchema,
						response: projectTaskSchema,
						status: 201,
						errors: {
							403: NOT_PIC,
							404: NOT_VISIBLE,
							422: `${NOT_ACTIVE} or the assignee cannot work tasks (\`projects.staff.assignee\`)`,
						},
					}),
				},
			)
			.put(
				'/projects/:id/tasks/:childId',
				async ({ params, body, erp }) => {
					const { id: projectId, childId } = child(params);
					return ok(await projects.updateTask(actorOf(erp), projectId, childId, taskBodySchema.parse(body)));
				},
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'Update a task (PIC only)',
						description: `Replaces the title, stage, assignee, due date and field start time of a task of an active project. ${WHO} Only the project person in charge may update tasks.`,
						params: projectChildParamSchema,
						body: taskBodySchema,
						response: projectTaskSchema,
						errors: {
							403: NOT_PIC,
							404: `${NOT_VISIBLE} or the task is not part of it (\`projects.childNotFound.task\`)`,
							422: `${NOT_ACTIVE} or the assignee cannot work tasks (\`projects.staff.assignee\`)`,
						},
					}),
				},
			)
			.post(
				'/projects/:id/tasks/:childId/status',
				async ({ params, body, erp }) => {
					const { id: projectId, childId } = child(params);
					return ok(await projects.setTaskStatus(actorOf(erp), projectId, childId, taskStatusSchema.parse(body).status));
				},
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'Move a task to another status',
						description: `Sets a task to \`todo\`, \`in_progress\` or \`done\` on an active project. ${WHO} The project person in charge moves any task; anyone else only a task assigned to them (another person's task answers 404, as if it did not exist).`,
						params: projectChildParamSchema,
						body: taskStatusSchema,
						response: projectTaskSchema,
						errors: {
							404: `${NOT_VISIBLE}, or the task is not part of it or (for a non-PIC) not assigned to the caller (\`projects.childNotFound.task\`)`,
							422: NOT_ACTIVE,
						},
					}),
				},
			)
			.delete(
				'/projects/:id/tasks/:childId',
				async ({ params, erp }) => {
					const { id: projectId, childId } = child(params);
					return ok(await projects.removeTask(actorOf(erp), projectId, childId));
				},
				{
					employeePortal: {},
					detail: routeDoc({
						summary: 'Remove a task (PIC only)',
						description: `Removes (soft) a task of an active project and returns it. ${WHO} Only the project person in charge may remove tasks.`,
						params: projectChildParamSchema,
						response: projectTaskSchema,
						errors: {
							403: NOT_PIC,
							404: `${NOT_VISIBLE} or the task is not part of it (\`projects.childNotFound.task\`)`,
							422: NOT_ACTIVE,
						},
					}),
				},
			)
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
			.get('/site-attendance/radius', async () => ok({ radiusMeters: await attendance.radius() }), {
				employeePortal: {},
				detail: routeDoc({
					summary: 'Get the site radius in force',
					description: `The radius, in metres, a phone must be within of the project site to check in or out. Shown as a hint before check-in; the server still decides. ${WHO}`,
					response: fieldPortalRadiusSchema,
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
					description: `Records the caller's arrival on an active project (\`multipart/form-data\`). The server stamps the time and measures the distance from the project's primary site address with PostGIS against the radius in force; a visit outside the radius is refused and nothing is stored. The selfie is mandatory. One check-in per employee, project and day. The project's PIC is notified (unless it is the caller). ${WHO} ${INVOLVED}`,
					upload: { field: 'selfie', description: 'Mandatory selfie: JPG, PNG or WebP, at most 5 MB', fields: siteCheckInFieldsSchema },
					response: fieldPortalSiteVisitSchema,
					status: 201,
					errors: {
						404: NOT_VISIBLE,
						409: 'The caller already checked in on this project today (`projects.siteAttendance.alreadyCheckedIn`)',
						413: 'The selfie is larger than 5 MB (`projects.selfie.size`)',
						422: `${NOT_ACTIVE}; the project has no site coordinates (\`projects.siteCoordinates\`); the phone is outside the radius (\`projects.siteAttendance.outOfRange.checkIn\`); the selfie is missing, empty or not a JPG, PNG or WebP (\`projects.selfie.*\`)`,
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
						description: `Closes the caller's own open visit. The check-out point is measured against the same site with the radius in force now; outside it the check-out is refused and the visit stays open. ${WHO} Another employee's visit answers 404.`,
						params: siteAttendanceIdParamSchema,
						body: siteCheckOutSchema,
						response: fieldPortalSiteVisitSchema,
						errors: {
							404: 'The visit does not exist or is not the caller\'s (`projects.notFound`)',
							409: 'The visit is already checked out (`projects.siteAttendance.alreadyCheckedOut`)',
							422: 'The project has no site coordinates (`projects.siteCoordinates`) or the phone is outside the radius (`projects.siteAttendance.outOfRange.checkOut`)',
						},
					}),
				},
			);
	}
}
