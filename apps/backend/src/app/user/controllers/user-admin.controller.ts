import type { ErpContext } from '@authorization/elysia-auth';
import { container } from 'tsyringe';
import { translator, type ApiKey } from '@providers/i18n/translator';
import { domainPlugin } from '@http/plugin';
import { errorEnvelope, ok, okPaginated } from '@http/response';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { emptyDataSchema } from '../contracts/user-response.contract';
import { adminUserSchema, memberRoleChangeSchema } from '../contracts/user-admin-response.contract';
import {
	updateUserRolesSchema,
	userIdParamsSchema,
	userQuerySchema,
} from '../contracts/admin.contract';
import { USER_ADMIN_SERVICE_TOKEN } from '../constants/di';
import { roleAssignmentContext } from '@authorization/role-assignment';
import type {
	TUserAdminScope,
	UserAdminService,
} from '../../user/services/user-admin.service';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '@providers/better-auth/ac/admin-ac';
import { UserManagementError } from '../errors/invitation.errors';
import type { TActor } from '../../user/services/invitation.service';

/** Drift guards: the documented `data` schemas must equal what the service returns. */
export type TUserAdminDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<UserAdminService['list']>>['data'][number], typeof adminUserSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<UserAdminService['updateRoles']>>, typeof memberRoleChangeSchema>>,
];

/** What the organization scope means for a caller who is not an application admin (shared by every route here). */
const SCOPE_NOTE =
	'An application admin reaches every account. Any other caller (an organization owner or admin) acts on the members of the selected organization only: an account outside it answers 404, and an application admin account answers 403.';

/** Errors shared by the account actions. */
const SCOPED_ERRORS = {
	403: 'The target is an application administrator account and the caller is not an application admin (`userAdmin.appAdminProtected`)',
	404: 'The user does not exist, is soft-deleted, or (for a caller who is not an application admin) is not a member of the selected organization (`user.notFound`)',
} as const;

/** Audit actor derived from the guard-resolved session, never client input. */
function actorFrom(erp: ErpContext, request: Request): TActor {
	return {
		userId: erp.session.user.id,
		email: erp.session.user.email,
		ip: request.headers.get('x-forwarded-for'),
		userAgent: request.headers.get('user-agent'),
	};
}

/**
 * Organization scope for a caller who is not an application admin
 * (ERP-0212): the organization owner manages the members of the selected
 * organization only. An application admin keeps the unscoped surface.
 */
function scopeOf(erp: ErpContext): TUserAdminScope | undefined {
	return hasAppRole(erp.session.user.role, GLOBAL_ADMIN_ROLE)
		? undefined
		: { organizationId: erp.organizationId };
}

/** Shared error mapping for the admin endpoints. */
function mapAdminError(
	error: unknown,
):
	| { status: number; key: ApiKey; params?: Record<string, string | number> }
	| { status: number; message: string }
	| null {
	if (error instanceof UserManagementError) {
		return { status: error.status, key: error.key, params: error.params };
	}
	return null;
}

/**
 * Phase-4 administration controller: account lifecycle (`/admin/users`).
 *
 * @remarks
 * HTTP concerns only — parsing, envelope/status mapping. Every business rule
 * (escalation guard, session revocation) lives in the service. The surface
 * rides the `erp` guard, so it requires a validated organization context and
 * the matching permission.
 *
 * The `/admin/roles` CRUD surface (dynamic role master data) was removed:
 * organization roles are a closed enum (`erpRoleNames` in
 * `@ims-erp/common`) with no per-organization rows to manage.
 *
 * The audit trail moved to `AuditController` (`@app/audit`) in W6 — see
 * `src/app/audit/controllers/audit.controller.ts`.
 */
export class UserAdminController {
	static plugin() {
		const userAdmin = container.resolve<UserAdminService>(
			USER_ADMIN_SERVICE_TOKEN,
		);

		return domainPlugin({
			name: 'user-management-admin',
			prefix: '/admin',
			tags: ['Users'],
			guards: 'erp',
		})
			.onError({ as: 'local' }, (ctx) => {
				const { error, set } = ctx;
				const t = translator(ctx);
				const mapped = mapAdminError(error);
				if (mapped) {
					set.status = mapped.status;
					const message =
						'key' in mapped ? t(mapped.key, mapped.params) : mapped.message;
					return errorEnvelope(mapped.status, message, [{ message }]);
				}
				return undefined;
			})

			// ---------------------------------------------------------------
			// Users
			// ---------------------------------------------------------------
			.get(
				'/users',
				async ({ query, erp }) =>
					okPaginated(await userAdmin.list(userQuerySchema.parse(query), scopeOf(erp))),
				{
					erp: { session: 'required', permission: ['member:read'] },
					detail: routeDoc({
						summary: 'List users',
						description: `Lists accounts with their active organization memberships, newest first by default. Filter by status, role, free text and organization; \`includeDeleted=true\` also lists soft-deleted accounts. The \`image\` field is a presigned URL, not the storage key. The listing never exposes credentials. An application admin sees every account; any other caller sees the members of the selected organization only, and the \`organizationId\` filter is then ignored.`,
						permission: ['member:read'],
						query: userQuerySchema,
						response: adminUserSchema,
						paginated: true,
					}),
				},
			)
			.post(
				'/users/:userId/deactivate',
				async ({ params, erp, request }) => {
					const { userId } = userIdParamsSchema.parse(params);
					await userAdmin.deactivate(
						userId,
						actorFrom(erp, request),
						scopeOf(erp),
					);
					return ok(null);
				},
				{
					erp: { session: 'required', permission: ['member:update'] },
					detail: routeDoc({
						summary: 'Deactivate a user',
						description: `Sets an active account to \`deactivated\` and revokes every session of the user. Memberships are kept, so \`restore\` brings the full context back. Audited as \`user.deactivated\`. ${SCOPE_NOTE} Answers 200 with \`data: null\`.`,
						permission: ['member:update'],
						params: userIdParamsSchema,
						response: emptyDataSchema,
						errors: { ...SCOPED_ERRORS, 409: 'The account is not active, so it cannot be deactivated (`userAdmin.cannotDeactivate`)' },
					}),
				},
			)
			.post(
				'/users/:userId/restore',
				async ({ params, erp, request }) => {
					const { userId } = userIdParamsSchema.parse(params);
					await userAdmin.restore(userId, actorFrom(erp, request), scopeOf(erp));
					return ok(null);
				},
				{
					erp: { session: 'required', permission: ['member:update'] },
					detail: routeDoc({
						summary: 'Restore a user',
						description: `Brings a deactivated or soft-deleted account back to \`active\` (a soft-deleted one also gets \`deletedAt\` cleared). Audited as \`user.restored\`. ${SCOPE_NOTE} Answers 200 with \`data: null\`.`,
						permission: ['member:update'],
						params: userIdParamsSchema,
						response: emptyDataSchema,
						errors: { ...SCOPED_ERRORS, 409: 'The account is already active (`userAdmin.accountAlreadyActive`)' },
					}),
				},
			)
			.delete(
				'/users/:userId',
				async ({ params, erp, request }) => {
					const { userId } = userIdParamsSchema.parse(params);
					await userAdmin.remove(
						userId,
						actorFrom(erp, request),
						scopeOf(erp),
					);
					return ok(null);
				},
				{
					erp: { session: 'required', permission: ['member:delete'] },
					detail: routeDoc({
						summary: 'Soft-delete a user',
						description: `Soft-deletes the account (\`deletedAt\` is set, nothing is removed) and revokes every session of the user. \`POST /admin/users/{userId}/restore\` reverses it. Audited as \`user.deleted\`. ${SCOPE_NOTE} Answers 200 with \`data: null\`.`,
						permission: ['member:delete'],
						params: userIdParamsSchema,
						response: emptyDataSchema,
						errors: SCOPED_ERRORS,
					}),
				},
			)
			.patch(
				'/users/:userId/roles',
				async ({ params, body, erp, request }) => {
					const { userId } = userIdParamsSchema.parse(params);
					const parsed = updateUserRolesSchema.parse(body);
					const scope = scopeOf(erp);
					// A non-admin caller changes roles in the selected organization only.
					const organizationId = scope ? scope.organizationId : parsed.organizationId;
					return ok(
						await userAdmin.updateRoles(
							userId,
							organizationId,
							parsed.roles,
							actorFrom(erp, request),
							roleAssignmentContext(erp),
							request.headers,
							scope,
						),
					);
				},
				{
					erp: { session: 'required', permission: ['member:update'] },
					detail: routeDoc({
						summary: 'Replace the organization roles of a user',
						description: `Replaces the complete list of organization roles of a member. The role-tier ladder (a caller may only hand out roles at or below their own tier) and the last-owner guard are enforced by the organization module; the change is audited as \`member.roleChanged\`. A caller who is not an application admin always acts in the selected organization (\`organizationId\` in the body is ignored); an application admin names the organization in the body. ${SCOPE_NOTE}`,
						permission: ['member:update'],
						params: userIdParamsSchema,
						body: updateUserRolesSchema,
						response: memberRoleChangeSchema,
						successDescription: 'The membership with its new roles',
						errors: {
							403: 'A requested role is above the caller tier (`organization.roleNotAssignable`), or the target is an application administrator account and the caller is not an application admin (`userAdmin.appAdminProtected`)',
							404: 'The user does not exist or is soft-deleted (`user.notFound`), is not a member of the selected organization, or holds no membership in the target organization (`organization.memberNotFound`)',
							409: 'The change would leave the organization without an owner (`organization.lastOwner`)',
						},
					}),
				},
			);
		// `GET /admin/audit` moved to `AuditController` (@app/audit) in W6 —
		// the ledger is a cross-cutting module, not a user-management concern.
		// `/admin/roles/*` (dynamic role CRUD) was removed with the closed
		// role enum.
	}
}
