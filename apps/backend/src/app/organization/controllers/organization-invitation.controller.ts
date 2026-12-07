import type { ErpContext } from '@authorization/elysia-auth';
import { isGlobalAdmin } from '@authorization/require-global-admin';
import {
	roleAssignmentContext,
	unassignableInviteRoles,
} from '@authorization/role-assignment';
import { container } from 'tsyringe';
import { DomainHttpError } from '@http/errors';
import { domainPlugin } from '@http/plugin';
import { buildInvitationTemplate } from '@app/user/utils/invitation-template';
import { created, ok, okPaginated } from '@http/response';
import type {
	InvitationService,
	TActor,
} from '../../user/services/invitation.service';
import {
	INVITATION_EMPLOYEE_PORT_TOKEN,
	INVITATION_SERVICE_TOKEN,
} from '../../user/constants/di';
import type { IInvitationEmployeePort } from '../../user/contracts/invitation-employee.port';
import { RoleNotAssignableError } from '../../user/errors/invitation.errors';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import {
	invitationRecordSchema,
	inviteResponseSchema,
} from '../../user/contracts/invitation-response.contract';
import type { TInvitationEmployeeResult } from '../../user/contracts/invitation-employee.port';
import {
	createOrgInvitationSchema,
	orgInvitationListParamsSchema,
	orgInvitationParamsSchema,
	orgInvitationQuerySchema,
	orgInvitationTemplateQuerySchema,
} from '../contracts/organization-invitation.contract';
import { organizationEmptySchema } from '../contracts/organization-response.contract';

/** What the HR adapter returns for one invited person (the employee shape is HR's, open here). */
type TInvitedPerson = TInvitationEmployeeResult<Record<string, unknown>> & { ok: true };

/** Drift guards: the documented `data` schemas must equal what the services return. */
export type TOrganizationInvitationDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<InvitationService['list']>>['data'][number], typeof invitationRecordSchema>>,
	AssertDoc<
		DocFits<
			| TInvitedPerson
			| {
					results: TInvitationEmployeeResult<Record<string, unknown>>[];
					succeeded: number;
					failed: number;
			  },
			typeof inviteResponseSchema
		>
	>,
];

/** The path organization is not the caller's selected one. */
const INVITATION_PATH_403 =
	'The path organization differs from the selected organization (the caller is not an application admin)';

/** A foreign organization's invitation answers 404 like a missing one. */
const INVITATION_NOT_FOUND =
	'The invitation does not exist, is deleted, or belongs to another organization (`invitation.notFound`)';

/** Audit actor from the guard-resolved session (never client input). */
function actorFrom(erp: ErpContext, request: Request): TActor {
	return {
		userId: erp.session.user.id,
		email: erp.session.user.email,
		ip: request.headers.get('x-forwarded-for'),
		userAgent: request.headers.get('user-agent'),
	};
}

/**
 * Binds the path's organization to the guard-resolved one.
 *
 * @remarks
 * The ERP guard resolves the organization from `x-organization-id` (or the
 * session's active organization), not from the URL, so a caller authorized in
 * organization A could otherwise pass organization B in the path and have the
 * permission check run against the wrong tenant. The organization exists only
 * once - in the path - and every handler reads it from there, so the two must
 * agree before anything is written.
 *
 * Application admins are exempt: they administer every organization
 * (ADR-0007) and reach organizations they hold no membership in, so their
 * guard context is one of many they may act on.
 */
function assertPathOrganization(erp: ErpContext, organizationId: string): void {
	if (isGlobalAdmin({ erp })) return;
	if (erp.organizationId !== organizationId) {
		throw new DomainHttpError(
			403,
			'Organization context does not match the requested organization',
		);
	}
}

/**
 * Organization-scoped invitation routes.
 *
 * @remarks
 * Owned by the organization module (path and permissions are organization
 * concerns) while the pipeline itself stays in `InvitationService`, reached
 * through its DI token - the same service-to-service seam the rest of the
 * codebase uses instead of importing another module's repository.
 *
 * Every id-targeted call passes `{ organizationId }` as the service scope:
 * an organization admin can act only on its own organization's invitations.
 * Application-wide invite/administration stays on `/admin/invitations`
 * (global-admin guarded).
 *
 * @throws 400 When body/query/path fail validation
 * @throws 401 When unauthenticated (erp guard)
 * @throws 403 When the path organization differs from the guard's, or the
 * caller lacks the route's permission
 * @throws 404 When the invitation is missing or owned by another organization
 * @throws 409 When a pending invitation already exists for the email
 */
export class OrganizationInvitationController {
	static plugin() {
		const invitationService = container.resolve<InvitationService>(
			INVITATION_SERVICE_TOKEN,
		);
		const employeePort = container.resolve<IInvitationEmployeePort<unknown>>(
			INVITATION_EMPLOYEE_PORT_TOKEN,
		);

		return domainPlugin({
			name: 'organization-invitations',
			prefix: '/organizations',
			tags: ['Organization'],
			guards: 'erp',
		})
			.get(
				'/:organizationId/invitations',
				async ({ params, query, erp }) => {
					const { organizationId } = orgInvitationListParamsSchema.parse(params);
					assertPathOrganization(erp, organizationId);
					const parsed = orgInvitationQuerySchema.parse(query);
					const result = await invitationService.list({
						...parsed,
						organizationId,
						page: parsed.page ?? 1,
						limit: parsed.limit ?? 50,
					});
					return okPaginated(result);
				},
				{
					erp: { session: 'required', permission: ['member:read'] },
					detail: routeDoc({
						summary: 'List the invitations of an organization',
						description:
							'Lists the invitations of the organization in the path (not deleted), pending ones first, then the others newest first. Filter by `status` and a partial `email`. The path organization must be the caller\'s selected organization (`x-organization-id`); an application admin may list any organization.',
						permission: ['member:read'],
						params: orgInvitationListParamsSchema,
						query: orgInvitationQuerySchema,
						response: invitationRecordSchema,
						paginated: true,
						errors: {
							403: 'The path organization differs from the selected organization (the caller is not an application admin)',
						},
					}),
				},
			)
			.post(
				'/:organizationId/invitations',
				async (ctx) => {
					const { organizationId } = orgInvitationListParamsSchema.parse(
						ctx.params,
					);
					assertPathOrganization(ctx.erp, organizationId);
					const actor = actorFrom(ctx.erp, ctx.request);
					const parsed = createOrgInvitationSchema.parse(ctx.body);
					// Role-assignment ladder: an org admin may not invite an
					// owner, and org HR may not invite admin/hr either. Checked
					// here, not only in the dialog, because this endpoint is the
					// boundary. Rejecting the whole batch keeps the result
					// honest: a partially-privileged batch would otherwise create
					// employees for rows whose roles were silently dropped.
					const assignment = roleAssignmentContext(ctx.erp);
					const requestedRoles = (Array.isArray(parsed) ? parsed : [parsed])
						.flatMap((row) => row.organizationRoles ?? []);
					const illegal = unassignableInviteRoles(assignment, requestedRoles);
					if (illegal.length > 0) {
						throw new RoleNotAssignableError(illegal);
					}
					// The organization comes from the path, never the body, so a
					// caller cannot redirect an invitation it is allowed to send.
					if (Array.isArray(parsed)) {
						const result = await employeePort.inviteBulk(
							parsed.map((row) => ({ ...row, organizationId })),
							actor,
						);
						return created(result);
					}
					const result = await employeePort.invite(
						{ ...parsed, organizationId },
						actor,
					);
					return created(result);
				},
				{
					erp: { session: 'required', permission: ['invitation:create'] },
					detail: routeDoc({
						summary: 'Invite one or more people into an organization',
						description:
							'Invites a person (object body) or up to 100 (array body) into the organization in the path and creates their employee record in the same step (through the HR module). The organization always comes from the path, never the body. For each invitee a pending account is created (or reused) and an email with a single-use link valid 3 days is queued; the invitee finishes on `POST /invitations/claim/{token}`. A pending invitation of the same organization and email is reused with a new token (`overwritten: true`). Roles come from the closed ERP role enum and `member` is always added. The whole request is rejected when any row asks for a role the caller may not hand out: `owner` is never invitable, and `hr` only by an owner or an application admin. The path organization must be the caller\'s selected organization unless the caller is an application admin. For an array body the answer is 201 even when some rows failed: read `results[]` (`ok: false` rows carry the reason).',
						permission: ['invitation:create'],
						params: orgInvitationListParamsSchema,
						body: createOrgInvitationSchema,
						response: inviteResponseSchema,
						status: 201,
						errors: {
							403: 'The path organization differs from the selected organization, or a requested role is not assignable by the caller (`invitation.roleNotAssignable`)',
							409: 'A live account already holds the email, or another organization or an investor invitation already has a pending invitation for it (`invitation.pendingExists`). Single body only: in a bulk body the row is reported in `results`',
							422: 'The payload is invalid for the invitation pipeline (`invitation.invalidPayload`, `invitation.bulkLimited`). Single body only for per-row causes',
						},
					}),
				},
			)
			.get(
				'/template',
				({ set, request }) => {
					const format = new URL(request.url).searchParams.get('format') === 'csv' ? 'csv' : 'xlsx';
					const file = buildInvitationTemplate(format);
					set.headers['content-type'] = file.contentType;
					set.headers['content-disposition'] = `attachment; filename="${file.fileName}"`;
					return file.body;
				},
				{
					erp: { session: 'required', permission: ['member:read'] },
					detail: routeDoc({
						summary: 'Download the bulk-invite template',
						description:
							'Returns a sample file with the header row and example rows for bulk invitations. The file is an attachment named `invitation-template.xlsx` or `invitation-template.csv`. Not bound to an organization: the path is `/organizations/template`.',
						permission: ['member:read'],
						query: orgInvitationTemplateQuerySchema,
						response: {
							raw: {
								status: 200,
								description: 'The template file',
								contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
							},
						},
						errors: [],
					}),
				},
			)
			.post(
				'/:organizationId/invitations/:invitationId/resend',
				async ({ params, erp, request }) => {
					const { organizationId, invitationId } =
						orgInvitationParamsSchema.parse(params);
					assertPathOrganization(erp, organizationId);
					await invitationService.resend(
						invitationId,
						actorFrom(erp, request),
						{ organizationId },
					);
					return ok(null);
				},
				{
					erp: { session: 'required', permission: ['invitation:create'] },
					detail: routeDoc({
						summary: 'Resend an invitation',
						description:
							'Sends the invitation again: a new token replaces the old one on the same row (the old link stops working) and the 3-day window restarts. Only a pending invitation of this organization can be resent. Audited as `invitation.resent`. Answers 200 with `data: null`.',
						permission: ['invitation:create'],
						params: orgInvitationParamsSchema,
						response: organizationEmptySchema,
						errors: {
							403: INVITATION_PATH_403,
							404: INVITATION_NOT_FOUND,
							409: 'The invitation is not pending (`invitation.notPending`)',
						},
					}),
				},
			)
			.post(
				'/:organizationId/invitations/:invitationId/cancel',
				async ({ params, erp, request }) => {
					const { organizationId, invitationId } =
						orgInvitationParamsSchema.parse(params);
					assertPathOrganization(erp, organizationId);
					await invitationService.cancel(
						invitationId,
						actorFrom(erp, request),
						{ organizationId },
					);
					return ok(null);
				},
				{
					erp: { session: 'required', permission: ['invitation:cancel'] },
					detail: routeDoc({
						summary: 'Cancel an invitation',
						description:
							'Moves a pending invitation of this organization to `cancelled`; its link stops working. Terminal states are final. Audited as `invitation.cancelled`. Answers 200 with `data: null`.',
						permission: ['invitation:cancel'],
						params: orgInvitationParamsSchema,
						response: organizationEmptySchema,
						errors: {
							403: INVITATION_PATH_403,
							404: INVITATION_NOT_FOUND,
							409: 'The invitation is not pending (`invitation.notPending`)',
						},
					}),
				},
			)
			.delete(
				'/:organizationId/invitations/:invitationId',
				async ({ params, erp, request }) => {
					const { organizationId, invitationId } =
						orgInvitationParamsSchema.parse(params);
					assertPathOrganization(erp, organizationId);
					await invitationService.deleteUnclaimed(
						invitationId,
						actorFrom(erp, request),
						{ organizationId },
					);
					return ok(null);
				},
				{
					erp: { session: 'required', permission: ['invitation:cancel'] },
					detail: routeDoc({
						summary: 'Delete a pending invitation',
						description:
							'Fixes a wrong-email invitation: soft-deletes the invitation and its pre-created pending account. Only while the invitation is pending; after it was claimed, deactivate the user instead. Audited as `invitation.deleted`. Answers 200 with `data: null`.',
						permission: ['invitation:cancel'],
						params: orgInvitationParamsSchema,
						response: organizationEmptySchema,
						errors: {
							403: INVITATION_PATH_403,
							404: INVITATION_NOT_FOUND,
							409: 'The invitation is not pending: a claimed invitation cannot be deleted (`invitation.claimed`)',
						},
					}),
				},
			);
	}
}
