import type { ErpContext } from '@authorization/elysia-auth';
import { roleAssignmentContext, unassignableInviteRoles } from '@authorization/role-assignment';
import { container } from 'tsyringe';
import {
	claimInvestorInvitationSchema,
	claimInvitationSchema,
	createInvitationSchema,
	invitationIdParamsSchema,
	invitationQuerySchema,
	usernameAvailableQuerySchema,
} from '../contracts/invitation.contract';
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
const CAN_INVITE = { permission: ['invitation:create'] } as const;
const CAN_CANCEL = { permission: ['invitation:cancel'] } as const;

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
			tags: ['User Management'],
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
				{ erp: CAN_INVITE },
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
				{ erp: CAN_INVITE },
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
				{ erp: CAN_INVITE },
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
				{ erp: CAN_INVITE },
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
				{ erp: CAN_CANCEL },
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
				{ erp: CAN_CANCEL },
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
			tags: ['Invitations'],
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
		}).get('/', async ({ query }) => {
			const { username } = usernameAvailableQuerySchema.parse(query);
			return ok({
				username,
				available: await userRepo.isUsernameAvailable(username),
			});
		});
	}
}
