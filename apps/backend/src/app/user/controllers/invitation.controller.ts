import type { ErpContext } from '@authorization/elysia-auth';
import { roleAssignmentContext, unassignableInviteRoles } from '@authorization/role-assignment';
import { container } from 'tsyringe';
import {
	claimInvestorInvitationSchema,
	claimInvitationSchema,
	claimTokenParamsSchema,
	createInvitationSchema,
	invitationIdParamsSchema,
	invitationQuerySchema,
	invitationTemplateQuerySchema,
	usernameAvailableQuerySchema,
} from '../contracts/invitation.contract';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import {
	claimPreviewSchema,
	claimResultSchema,
	invitationRecordSchema,
	inviteResponseSchema,
	usernameAvailabilitySchema,
} from '../contracts/invitation-response.contract';
import { emptyDataSchema } from '../contracts/user-response.contract';
import type { TInvitationEmployeeResult } from '../contracts/invitation-employee.port';
import {
	INVITATION_EMPLOYEE_PORT_TOKEN,
	INVITATION_SERVICE_TOKEN,
	USER_MANAGEMENT_REPOSITORY_TOKEN,
} from '../constants/di';
import type { IInvitationEmployeePort } from '../contracts/invitation-employee.port';
import type {
	InvitationService,
	TActor,
	TInvitationScope,
} from '../../user/services/invitation.service';
import type { IUserManagementRepository } from '../contracts/user-management.repository.interface';
import {
	RoleNotAssignableError,
	UserManagementError,
} from '../errors/invitation.errors';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '@providers/better-auth/ac/admin-ac';
import { domainPlugin } from '@http/plugin';
import { buildInvitationTemplate } from '../utils/invitation-template';
import { created, errorEnvelope, ok, okPaginated } from '@http/response';

/** What the HR adapter returns for one invited person (the employee shape is HR's, open here). */
type TInvitedPerson = TInvitationEmployeeResult<Record<string, unknown>> & { ok: true };

/** Drift guards: the documented `data` schemas must equal what the services return. */
export type TInvitationDocs = [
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
	AssertDoc<DocFits<{ userId: string; organizationName: string | null; next: string }, typeof claimResultSchema>>,
	AssertDoc<DocFits<{ email: string; name: string; type: 'app' | 'org' | 'investor'; phone?: string | null }, typeof claimPreviewSchema>>,
	AssertDoc<DocFits<{ username: string; available: boolean }, typeof usernameAvailabilitySchema>>,
];

/** Errors of the id-targeted admin routes: a foreign organization's id answers 404 like a missing one. */
const INVITATION_NOT_FOUND = 'The invitation does not exist, is deleted, or (for a caller who is not an application admin) belongs to another organization (`invitation.notFound`)';

/** Errors of every claim-token lookup (the token is the only credential of the public claim routes). */
const CLAIM_TOKEN_422 =
	'The link is invalid, expired, cancelled or already used (`invitation.invalidLink`, `invitation.expired`, `invitation.inactive`, `invitation.alreadyUsed`)';

/**
 * Extracts the audit actor from the guard-resolved context. Identity comes
 * from the session (server-side), never client input.
 */
function actorFrom(erp: ErpContext, request: Request): TActor {
	return {
		userId: erp.session.user.id,
		email: erp.session.user.email,
		ip: request.headers.get('x-forwarded-for'),
		userAgent: request.headers.get('user-agent'),
	};
}

/**
 * Invitation guards (PH-UNDANG-F2, ERP-0212): the organization owner invites
 * (OA12), so the routes require the organization `invitation` grants instead
 * of the platform `admin` role. `owner` and `admin` hold
 * `invitation:create`/`invitation:cancel`; `hr` holds neither (P7-4). The
 * `erp` guard also requires a membership in the selected organization.
 */
// ADR-0034 (BE-5-3): invitations need a signed-in person; API keys are refused.
const CAN_INVITE = { permission: ['invitation:create'], session: 'required' } as const;
const CAN_CANCEL = { permission: ['invitation:cancel'], session: 'required' } as const;

/** Whether the caller holds the platform administrator role. */
function isAppAdmin(erp: ErpContext): boolean {
	return hasAppRole(erp.session.user.role, GLOBAL_ADMIN_ROLE);
}

/**
 * Ownership scope for id-targeted invitation calls: an application admin
 * reaches every invitation, anyone else only those of the selected
 * organization (a foreign id answers 404, never acts).
 */
function scopeOf(erp: ErpContext): TInvitationScope | undefined {
	return isAppAdmin(erp) ? undefined : { organizationId: erp.organizationId };
}

/**
 * Invitation administration + public claim-flow controller.
 *
 * @remarks
 * Layered boundary: HTTP concerns only — parsing, envelope/status mapping —
 * business logic lives in {@link InvitationService}. The claim flow is
 * public but token-gated (single-use hashed token; no session required);
 * admin routes require the organization `invitation` grants (owner/admin).
 *
 * Admin routes live under `/admin/invitations` so every application-admin
 * surface shares one prefix. The claim flow stays at `/invitations/claim`,
 * mounted as its own plugin: it is public, sessionless, and must not inherit
 * the admin guard.
 */
export class InvitationController {
	static plugin() {
		const invitationService = container.resolve<InvitationService>(
			INVITATION_SERVICE_TOKEN,
		);
		const employeePort = container.resolve<IInvitationEmployeePort<unknown>>(
			INVITATION_EMPLOYEE_PORT_TOKEN,
		);

		return domainPlugin({
			name: 'user-management-invitations',
			prefix: '/admin/invitations',
			tags: ['Users'],
			guards: 'erp',
		}).onError({ as: 'local' }, (ctx) => {
			const { error, set } = ctx;
			if (error instanceof UserManagementError) {
				set.status = error.status;
				return errorEnvelope(error.status, error.message, [
					{ field: null, message: error.message },
				]);
			}
			return undefined;
		})
			.post(
				'/',
				async (ctx) => {
					const actor = actorFrom(ctx.erp, ctx.request);
					const body = createInvitationSchema.parse(ctx.body);
					// A non-admin caller (the owner) only invites into the
					// selected organization: any organization id or slug in the
					// body is replaced by it (record ownership is server-side).
					const pin = <T extends { organizationId?: string }>(row: T): T =>
						isAppAdmin(ctx.erp)
							? row
							: { ...row, organizationId: ctx.erp.organizationId };
					const parsed = Array.isArray(body) ? body.map(pin) : pin(body);
					// Role-assignment ladder, same rule as the organization
					// surface: `owner` is never invitable, and the caller's tier
					// decides whether `admin`/`hr` are. Application admins clear
					// every tier except `owner`.
					const assignment = roleAssignmentContext(ctx.erp);
					const requestedRoles = (Array.isArray(parsed) ? parsed : [parsed])
						.flatMap((row) => row.organizationRoles ?? []);
					const illegal = unassignableInviteRoles(assignment, requestedRoles);
					if (illegal.length > 0) {
						throw new RoleNotAssignableError(illegal);
					}
					// Invite and employee creation are one step (ERP-0034): the port
					// is implemented by HR, so this controller never imports HR.
					if (Array.isArray(parsed)) {
						const result = await employeePort.inviteBulk(parsed, actor);
						return created(result);
					}
					const result = await employeePort.invite(parsed, actor);
					return created(result);
				},
				{
					erp: CAN_INVITE,
					detail: routeDoc({
						summary: 'Invite one or more people',
						description:
							'Invites a person (object body) or up to 100 (array body) into an organization and creates their employee record in the same step (through the HR module). For each invitee a pending account is created (or reused) and an email with a single-use link valid 3 days is queued; the invitee finishes on `POST /invitations/claim/{token}`. A pending invitation for the same email is reused with a new token (`overwritten: true`; the old link stops working). A caller who is not an application admin always invites into the selected organization: `organizationId` and `organizationSlug` in the body are replaced. Without either, the single live organization is used. Roles come from the closed ERP role enum and `member` is always added; `owner` is never invitable and `admin`/`hr` depend on the caller tier. For an array body the answer is 201 even when some rows failed: read `results[]` (`ok: false` rows carry the reason, the other rows are unaffected).',
						permission: CAN_INVITE.permission,
						body: createInvitationSchema,
						response: inviteResponseSchema,
						status: 201,
						errors: {
							403: 'A requested organization role is not assignable by the caller (`invitation.roleNotAssignable`)',
							409: 'A live account already holds the email, or another organization (or an investor invitation) already has a pending invitation for it (`invitation.pendingExists`). Single body only: in a bulk body the row is reported in `results`',
							422: 'There is no organization to invite into, or the payload is invalid, or the array exceeds 100 rows (`invitation.invalidPayload`, `invitation.bulkLimited`, `invitation.unknownOrganizationSlug`). Single body only for per-row causes',
						},
					}),
				},
			)
			.get(
				'/',
				async ({ query, erp }) => {
					const parsed = invitationQuerySchema.parse(query);
					const result = await invitationService.list({
						...parsed,
						// Org-scoped callers are pinned to their own organization;
						// global admins may pass any organizationId filter.
						organizationId: isAppAdmin(erp)
							? parsed.organizationId
							: erp.organizationId,
						page: 1,
						limit: 50,
					});
					return okPaginated(result);
				},
				{
					erp: CAN_INVITE,
					detail: routeDoc({
						summary: 'List invitations',
						description:
							'Lists invitations (not deleted), pending ones first, then the others newest first. Filter by status, organization and a partial email. The list is not paginated by the request: it always returns the first page of 50 rows (`page` and `limit` are ignored). An application admin sees every organization; any other caller only the selected organization (the `organizationId` filter is ignored).',
						permission: CAN_INVITE.permission,
						query: invitationQuerySchema,
						response: invitationRecordSchema,
						paginated: true,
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
					erp: CAN_INVITE,
					detail: routeDoc({
						summary: 'Download the bulk-invite template',
						description:
							'Returns a sample file with the header row and example rows that `POST /admin/invitations` bulk uploads round-trip with. Multiple roles in one cell are separated by `|`. The file is an attachment named `invitation-template.xlsx` or `invitation-template.csv`.',
						permission: CAN_INVITE.permission,
						query: invitationTemplateQuerySchema,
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
				'/:invitationId/resend',
				async ({ params, erp, request }) => {
					await invitationService.resend(
						invitationIdParamsSchema.parse(params).invitationId,
						actorFrom(erp, request),
						scopeOf(erp),
					);
					return ok(null);
				},
				{
					erp: CAN_INVITE,
					detail: routeDoc({
						summary: 'Resend an invitation',
						description:
							'Sends the invitation again: a new token replaces the old one on the same row (the old link stops working) and the 3-day window restarts. Only a pending invitation can be resent. Audited as `invitation.resent`. Answers 200 with `data: null`.',
						permission: CAN_INVITE.permission,
						params: invitationIdParamsSchema,
						response: emptyDataSchema,
						errors: {
							404: INVITATION_NOT_FOUND,
							409: 'The invitation is not pending (`invitation.notPending`)',
						},
					}),
				},
			)
			.post(
				'/:invitationId/cancel',
				async ({ params, erp, request }) => {
					await invitationService.cancel(
						invitationIdParamsSchema.parse(params).invitationId,
						actorFrom(erp, request),
						scopeOf(erp),
					);
					return ok(null);
				},
				{
					erp: CAN_CANCEL,
					detail: routeDoc({
						summary: 'Cancel an invitation',
						description:
							'Moves a pending invitation to `cancelled`; its link stops working. Terminal states are final. Audited as `invitation.cancelled`. Answers 200 with `data: null`.',
						permission: CAN_CANCEL.permission,
						params: invitationIdParamsSchema,
						response: emptyDataSchema,
						errors: {
							404: INVITATION_NOT_FOUND,
							409: 'The invitation is not pending (`invitation.notPending`)',
						},
					}),
				},
			)
			.delete(
				'/:invitationId',
				async ({ params, erp, request }) => {
					await invitationService.deleteUnclaimed(
						invitationIdParamsSchema.parse(params).invitationId,
						actorFrom(erp, request),
						scopeOf(erp),
					);
					return ok(null);
				},
				{
					erp: CAN_CANCEL,
					detail: routeDoc({
						summary: 'Delete a pending invitation',
						description:
							'Fixes a wrong-email invitation: soft-deletes the invitation and its pre-created pending account. Only while the invitation is pending; after it was claimed, deactivate the user instead (`POST /admin/users/{userId}/deactivate`). Audited as `invitation.deleted`. Answers 200 with `data: null`.',
						permission: CAN_CANCEL.permission,
						params: invitationIdParamsSchema,
						response: emptyDataSchema,
						errors: {
							404: INVITATION_NOT_FOUND,
							409: 'The invitation was already claimed, cancelled or expired (`invitation.claimed`)',
						},
					}),
				},
			);
	}
}

/**
 * Public claim flow — token-gated, no session.
 *
 * @remarks
 * Deliberately unguarded and un-prefixed by `/admin`: the recipient of an
 * invitation follows a link from an email before they hold any account. The
 * token itself is the authorization (single-use, stored hashed).
 */
export class InvitationClaimController {
	static plugin() {
		const invitationService = container.resolve<InvitationService>(
			INVITATION_SERVICE_TOKEN,
		);

		return domainPlugin({
			name: 'invitation-claim',
			prefix: '/invitations',
			tags: ['Users'],
		})
			.post(
				'/claim/:token',
				async ({ params, body, request, set }) => {
					// ERP-0254: an investor claim has no personal data section.
					const target = await invitationService.resolveClaimToken(params.token);
					const input =
						target.invitation.type === 'investor'
							? claimInvestorInvitationSchema.parse(body)
							: claimInvitationSchema.parse(body);
					const result = await invitationService.claim(
						params.token,
						input,
						// Real claim request headers (origin/user-agent/IP) are
						// forwarded so the post-claim sign-in passes CSRF/origin
						// validation and the session carries request context.
						request.headers,
					);
					if (result.setCookie) {
						set.headers['set-cookie'] = result.setCookie;
					}
					return ok({
						userId: result.userId,
						organizationName: result.organizationName,
						// ERP-0254: an investor lands on the investor portal home.
						next: result.investor ? '/' : '/profile/complete',
					});
				},
				{
					detail: routeDoc({
						summary: 'Claim an invitation',
						description:
							'Public route: it takes no session or credential; the single-use token in the path is the authorization. The invitee chooses a username, password and phone and (staff invitations only) gives personal data, which the HR module stores. On success the account becomes `active`, the organization membership with the invited roles is created, the invitation is marked `accepted`, and a sign-in session cookie is set on the response (best effort for an investor invitation, who signs in on the investor portal). The body for an `investor` invitation has no `personal` section. Username and phone availability are re-checked server-side.',
						params: claimTokenParamsSchema,
						body: claimInvitationSchema,
						response: claimResultSchema,
						errors: {
							409: 'The username or phone is already taken (`claim.usernameTaken`, `claim.phoneInUse`, `claim.alreadyInUse`), or the invited account is missing or already active (`invitation.claimUserMissing`, `invitation.claimAlreadyActive`, `invitation.claimInvalid`)',
							422: CLAIM_TOKEN_422,
						},
					}),
				},
			)
			.get(
				'/claim/:token',
				async ({ params }) => {
					const target = await invitationService.resolveClaimToken(
						params.token,
					);
					// Public surface: only what the claim forms need. Email is
					// read-only display context on the claim page. `type` lets
					// each web app refuse the other's tokens (ERP-0254: web-admin
					// refuses `investor`, web-investor refuses the rest); an
					// investor claim prefills the phone of the investor row.
					const prefill = await invitationService.claimPrefill(target);
					return ok({
						email: target.user.email,
						name: target.user.name,
						type: target.invitation.type,
						...(prefill ? { phone: prefill.phone } : {}),
					});
				},
				{
					detail: routeDoc({
						summary: 'Preview an invitation claim',
						description:
							'Public route: it takes no session or credential; the single-use token in the path is the authorization. Returns only what the claim form needs: the invited email and name (read-only context), the invitation `type` (each web app refuses the types that are not its own) and, for an investor invitation, the phone prefilled from the investor record. Nothing is consumed by reading it.',
						params: claimTokenParamsSchema,
						response: claimPreviewSchema,
						errors: {
							409: 'The invited account is missing or already active (`invitation.claimUserMissing`, `invitation.claimAlreadyActive`)',
							422: CLAIM_TOKEN_422,
						},
					}),
				},
			);
	}
}

/**
 * Username availability check.
 *
 * @remarks
 * Public (no guard): the claim form needs availability feedback before the
 * visitor holds any session. It only exposes a boolean for a candidate
 * handle, so the response is non-enumerating.
 *
 * Moved off `/users/username-available` — that path sat inside the
 * self-service `/users` plugin and collided with its `/:userId` parameter
 * route.
 */
export class UsernameCheckController {
	static plugin() {
		const userRepo = container.resolve<IUserManagementRepository>(
			USER_MANAGEMENT_REPOSITORY_TOKEN,
		);
		return domainPlugin({
			name: 'username-availability',
			prefix: '/username-availability',
			tags: ['Users'],
		}).get(
			'/',
			async ({ query }) => {
				const { username } = usernameAvailableQuerySchema.parse(query);
				return ok({
					username,
					available: await userRepo.isUsernameAvailable(username),
				});
			},
			{
				detail: routeDoc({
					summary: 'Check username availability',
					description:
						'Public route: it takes no session or credential. The claim form uses it to give feedback before the visitor has an account. Answers only whether one candidate username is free, so it does not list accounts. A username that fails the format rule (3 to 30 letters, digits or underscores) answers 400.',
					query: usernameAvailableQuerySchema,
					response: usernameAvailabilitySchema,
				}),
			},
		);
	}
}
