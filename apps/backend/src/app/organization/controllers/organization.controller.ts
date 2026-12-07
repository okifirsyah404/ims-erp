import { container } from 'tsyringe';
import { translator } from '@providers/i18n/translator';
import { domainPlugin } from '@http/plugin';
import { errorEnvelope, ok, okPaginated } from '@http/response';
import type { ErpContext } from '@authorization/elysia-auth';
import { isGlobalAdmin } from '@authorization/require-global-admin';
import { parseRoleList } from '@ims-erp/common';
import {
	addMemberSchema,
	memberIdParamsSchema,
	memberQuerySchema,
	organizationIdParamsSchema,
	organizationQuerySchema,
	updateMemberRoleSchema,
	updateOrganizationSchema,
} from '../contracts/organization.contract';
import { ORGANIZATION_SERVICE_TOKEN } from '../constants/di';
import {
	OrganizationService,
	type TMemberAssignmentContext,
} from '../services/organization.service';
import { organizationImageFrom } from '../utils/organization-image';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import {
	organizationEmptySchema,
	organizationImageResultSchema,
	organizationImageUrlSchema,
	organizationListItemSchema,
	organizationMemberAddedSchema,
	organizationMemberRoleSchema,
	organizationMemberSchema,
	organizationMineListSchema,
	organizationRecordSchema,
} from '../contracts/organization-response.contract';
import type { TOrganizationSelect } from '@drizzle/schemas/auth.schema';

/** Drift guards: the documented `data` schemas must equal what the service returns. */
export type TOrganizationDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<OrganizationService['listMyOrganizations']>>, typeof organizationMineListSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<OrganizationService['listOrganizations']>>['data'][number], typeof organizationListItemSchema>>,
	AssertDoc<DocFits<TOrganizationSelect, typeof organizationRecordSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<OrganizationService['setImage']>>, typeof organizationImageResultSchema>>,
	AssertDoc<DocFits<{ url: Awaited<ReturnType<OrganizationService['getImage']>> }, typeof organizationImageUrlSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<OrganizationService['listMembers']>>['data'][number], typeof organizationMemberSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<OrganizationService['addMember']>>, typeof organizationMemberAddedSchema>>,
	AssertDoc<DocFits<{ id: string; role: string }, typeof organizationMemberRoleSchema>>,
];

/** A missing or soft-deleted organization answers 404 on every id-targeted route. */
const ORGANIZATION_NOT_FOUND = 'The organization does not exist or is soft-deleted (`organization.notFound`)';
import type { TActor } from '@app/user/services/invitation.service';
import {
	LastOrganizationError,
	LastOwnerError,
	MemberNotFoundError,
	MemberRoleNotAssignableError,
	OrganizationNotFoundError,
	OrganizationNotDeletedError,
	OrganizationSlugTakenError,
} from '../errors/organization.errors';

/**
 * Role-assignment context for member add/update, from the guard-resolved
 * session (never client input).
 *
 * @param erp - The guard context: caller's membership row plus platform role
 */
function memberAssignmentContext(erp: ErpContext): TMemberAssignmentContext {
	return {
		callerRoles: parseRoleList(erp.member.role),
		isPlatformAdmin: isGlobalAdmin({ erp }),
	};
}

/**
 * Audit actor from the guard-resolved session (never client input), for the
 * member role change and removal entries (P7-1).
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
 * HTTP boundary for the organization module's organization-scoped routes.
 *
 * @remarks
 * Mounted as two plugins because organization creation has different
 * preconditions than every other route:
 *
 * - {@link OrganizationController.plugin} - all organization-scoped routes.
 *   Requires a valid session plus an organization context (`erpGuard`).
 * - {@link import('./organization-bootstrap.controller').OrganizationBootstrapController}
 *   - creation only. Requires a valid session and an application admin, but
 *   NO organization context, so a membershipless admin can create the first
 *   organization.
 *
 * Together they serve multiple organizations inside one company (ADR-0007).
 * The service owns the cross-organization rules (last-organization guard,
 * per-organization role provisioning). The service is resolved from the
 * tsyringe container here (the HTTP boundary), never deeper.
 *
 * @throws 400 When query/path/body parameters fail validation
 * @throws 401 When unauthenticated (erp guard)
 * @throws 403 When the caller lacks the requested permission (erp guard), or
 * Better Auth rejects the forwarded call (owner escalation rules)
 * @throws 404 When an id-targeted lookup finds no alive row
 * @throws 409 On slug conflicts, double delete/restore, last-owner
 * protection, or deleting the final live organization
 */
/**
 * Session-only plugin for `GET /organizations/mine`: the caller's own
 * memberships. No organization context is required (the switcher needs the
 * list before any org is active), so it does not ride `erpGuard`.
 */
export class OrganizationMembershipController {
	static plugin() {
		const organizationService = container.resolve<OrganizationService>(
			ORGANIZATION_SERVICE_TOKEN,
		);

		return domainPlugin({
			name: 'organizations-mine',
			prefix: '/organizations',
			tags: ['Organization'],
			guards: 'session',
		}).get(
			'/mine',
			async ({ erp }) =>
				ok(await organizationService.listMyOrganizations(erp.session.user.id)),
			{
				erpSession: { session: true },
				detail: routeDoc({
					summary: 'List my organizations',
					description:
						"Lists the live (not soft-deleted) organizations where the caller holds a membership, oldest first, each with the caller's own role string (comma-joined). Needs a session only, no active organization: the organization switcher calls it before any organization is selected. `logo` is a presigned, expiring URL.",
					response: organizationMineListSchema,
				}),
			},
		);
	}
}

export class OrganizationController {
	/**
	 * Builds the Elysia plugin mounting the organization-scoped routes.
	 *
	 * @remarks
	 * Resolves {@link OrganizationService} from the tsyringe container once
	 * at plugin build time. Validation failures are mapped by the shared
	 * {@link domainPlugin} hook; the module's domain errors (404/409) are
	 * mapped by the local `onError` arm below.
	 *
	 * @returns An Elysia instance with the `/organizations` route group mounted
	 */
	static plugin() {
		const organizationService = container.resolve<OrganizationService>(
			ORGANIZATION_SERVICE_TOKEN,
		);

		return domainPlugin({
			name: 'organizations',
			prefix: '/organizations',
			tags: ['Organization'],
			guards: 'erp',
		})
			.onError({ as: 'local' }, (ctx) => {
				const { error, set } = ctx;
				const t = translator(ctx);
				if (
					error instanceof OrganizationNotFoundError ||
					error instanceof MemberNotFoundError
				) {
					set.status = 404;
					return errorEnvelope(404, t('common.notFound'), [
						{ message: t(error.key) },
					]);
				}
				if (
					error instanceof OrganizationSlugTakenError ||
					error instanceof OrganizationNotDeletedError ||
					error instanceof LastOwnerError ||
					error instanceof LastOrganizationError
				) {
					set.status = 409;
					return errorEnvelope(409, t('common.conflict'), [
						{ message: t(error.key) },
					]);
				}
				if (error instanceof MemberRoleNotAssignableError) {
					set.status = 403;
					return errorEnvelope(403, t('common.forbidden'), [
						{ message: t(error.key, { roles: error.roles.join(', ') }) },
					]);
				}
				return undefined;
			})
			// List
			.get(
				'',
				async ({ query }) =>
					okPaginated(
						await organizationService.listOrganizations({
							page: query.page,
							limit: query.limit,
							includeDeleted: query.includeDeleted,
						}),
					),
				{
					query: organizationQuerySchema,
					erp: { permission: ['organization:read'] },
					detail: routeDoc({
						summary: 'List organizations',
						description:
							'Lists organizations oldest first with their member count. Soft-deleted organizations are left out unless `includeDeleted=true`. `logo` is a presigned, expiring URL.',
						permission: ['organization:read'],
						query: organizationQuerySchema,
						response: organizationListItemSchema,
						paginated: true,
					}),
				},
			)
			// Detail
			.get(
				'/:organizationId',
				async ({ params }) => {
					const row = await organizationService.getOrganization(
						params.organizationId,
					);
					return ok(row);
				},
				{
					params: organizationIdParamsSchema,
					erp: { permission: ['organization:read'] },
					detail: routeDoc({
						summary: 'Get an organization',
						description:
							'Returns one organization row. A soft-deleted organization answers 404. `logo` is the stored object key, not a URL: use `GET /organizations/{organizationId}/image-profile` for a presigned URL.',
						permission: ['organization:read'],
						params: organizationIdParamsSchema,
						response: organizationRecordSchema,
						errors: { 404: ORGANIZATION_NOT_FOUND },
					}),
				},
			)
			// Update
			.patch(
				'/:organizationId',
				async ({ request, params, body }) => {
					const row = await organizationService.updateOrganization(
						request.headers,
						params.organizationId,
						body,
					);
					return ok(row);
				},
				{
					params: organizationIdParamsSchema,
					body: updateOrganizationSchema,
					erp: { session: 'required', permission: ['organization:update'] },
					detail: routeDoc({
						summary: 'Update an organization',
						description:
							'Partial update of the profile (name, logo URL, description, metadata) through Better Auth, which runs its own organization permission check with the caller\'s session. At least one field is required; the slug cannot change. An empty `description` clears it. Returns the updated row.',
						permission: ['organization:update'],
						params: organizationIdParamsSchema,
						body: updateOrganizationSchema,
						response: organizationRecordSchema,
						errors: {
							404: `${ORGANIZATION_NOT_FOUND}. Better Auth refusing the change (a 403 on its side) is also reported as \`organization.memberNotFound\``,
						},
					}),
				},
			)
			// Soft delete
			.delete(
				'/:organizationId',
				async ({ request, params }) => {
					await organizationService.deleteOrganization(
						request.headers,
						params.organizationId,
					);
					return ok(null);
				},
				{
					params: organizationIdParamsSchema,
					erp: { session: 'required', permission: ['organization:delete'] },
					detail: routeDoc({
						summary: 'Delete an organization',
						description:
							'Soft-deletes the organization (the row and its membership history stay; Better Auth\'s hard delete is never used). The caller\'s own active organization is released when the session carries a cookie, so the caller is not stuck on a deleted organization; other members are released at their next sign-in. The last live organization cannot be deleted. Answers 200 with `data: null`.',
						permission: ['organization:delete'],
						params: organizationIdParamsSchema,
						response: organizationEmptySchema,
						errors: {
							404: ORGANIZATION_NOT_FOUND,
							409: 'This is the last live organization (`organization.lastOrganization`)',
						},
					}),
				},
			)
			// Restore
			.post(
				'/:organizationId/restore',
				async ({ params }) => {
					await organizationService.restoreOrganization(params.organizationId);
					return ok(null);
				},
				{
					params: organizationIdParamsSchema,
					erp: { session: 'required', permission: ['organization:delete'] },
					detail: routeDoc({
						summary: 'Restore an organization',
						description:
							'Clears the soft-delete mark of a deleted organization. Does not change any session\'s active organization. Answers 200 with `data: null`.',
						permission: ['organization:delete'],
						params: organizationIdParamsSchema,
						response: organizationEmptySchema,
						errors: {
							404: 'The organization does not exist (`organization.notFound`)',
							409: 'The organization is not deleted (`organization.notDeleted`)',
						},
					}),
				},
			)
			// Profile image: replace (multipart WebP `file`)
			.post(
				'/:organizationId/image-profile',
				async ({ request, params, body }) => {
					const result = await organizationService.setImage(
						request.headers,
						params.organizationId,
						organizationImageFrom(body),
					);
					return ok(result);
				},
				{
					params: organizationIdParamsSchema,
					erp: { session: 'required', permission: ['organization:update'] },
					detail: routeDoc({
						summary: 'Upload the organization image',
						description:
							'Replaces the profile image. Send a `multipart/form-data` field `file`: PNG, JPG, WebP or HEIC, at most 2 MiB. The format is detected from the bytes (not the content type) and the image is converted to WebP (512 px) and stored; the object key becomes the organization `logo`. Returns the organization id and the stored key. Unlike the profile update, this write does not go through Better Auth.',
						permission: ['organization:update'],
						params: organizationIdParamsSchema,
						upload: { field: 'file', description: 'The image file, at most 2 MiB' },
						response: organizationImageResultSchema,
						errors: {
							404: ORGANIZATION_NOT_FOUND,
							422: 'The file is missing, empty, larger than 2 MiB or not a decodable image (`common.imageInvalid`)',
						},
					}),
				},
			)
			// Profile image: read (presigned URL)
			.get(
				'/:organizationId/image-profile',
				async ({ params }) =>
					ok({ url: await organizationService.getImage(params.organizationId) }),
				{
					params: organizationIdParamsSchema,
					erp: { permission: ['organization:read'] },
					detail: routeDoc({
						summary: 'Get the organization image URL',
						description:
							'Returns a presigned, expiring URL of the profile image, or `url: null` before the first upload.',
						permission: ['organization:read'],
						params: organizationIdParamsSchema,
						response: organizationImageUrlSchema,
						errors: { 404: ORGANIZATION_NOT_FOUND },
					}),
				},
			)
			// Profile image: clear
			.delete(
				'/:organizationId/image-profile',
				async ({ request, params }) => {
					const result = await organizationService.setImage(
						request.headers,
						params.organizationId,
						null,
					);
					return ok(result);
				},
				{
					params: organizationIdParamsSchema,
					erp: { session: 'required', permission: ['organization:update'] },
					detail: routeDoc({
						summary: 'Remove the organization image',
						description:
							'Clears the profile image: the `logo` becomes null (the stored object is not deleted). Returns the organization id with `imageKey: null`.',
						permission: ['organization:update'],
						params: organizationIdParamsSchema,
						response: organizationImageResultSchema,
						errors: { 404: ORGANIZATION_NOT_FOUND },
					}),
				},
			)
			// Members: list
			.get(
				'/:organizationId/members',
				async ({ params, query }) =>
					okPaginated(
						await organizationService.listMembers(params.organizationId, {
							page: query.page,
							limit: query.limit,
							role: query.role,
							userId: query.userId,
						}),
					),
				{
					params: organizationIdParamsSchema,
					query: memberQuerySchema,
					erp: { session: 'required', permission: ['member:read'] },
					detail: routeDoc({
						summary: 'List the members of an organization',
						description:
							'Lists the members of the organization in the path with the identity of each user. Filter by `role` (the role list contains it) or by `userId` (at most one row). `user.image` is a presigned, expiring URL.',
						permission: ['member:read'],
						params: organizationIdParamsSchema,
						query: memberQuerySchema,
						response: organizationMemberSchema,
						paginated: true,
						errors: [],
					}),
				},
			)
			// Members: add
			.post(
				'/:organizationId/members',
				async ({ request, params, body, status, erp }) => {
					const member = await organizationService.addMember(
						request.headers,
						params.organizationId,
						body,
						memberAssignmentContext(erp),
					);
					return status(201, ok(member));
				},
				{
					params: organizationIdParamsSchema,
					body: addMemberSchema,
					erp: { session: 'required', permission: ['member:create'] },
					detail: routeDoc({
						summary: 'Add a member',
						description:
							'Adds an existing user to the organization directly (no invitation) through Better Auth and notifies the user (`org.member_added`). `member` is always added to the role list. Role rules: `owner` can be granted only by a caller who is an owner of the organization (an application admin without an owner membership cannot), `hr` only by an owner or an application admin, every other role by any caller allowed `member:create`. Returns the new member id.',
						permission: ['member:create'],
						params: organizationIdParamsSchema,
						body: addMemberSchema,
						response: organizationMemberAddedSchema,
						status: 201,
						errors: {
							403: 'A requested role is above the caller\'s tier (`organization.roleNotAssignable`)',
							404: ORGANIZATION_NOT_FOUND,
						},
					}),
				},
			)
			// Members: update role
			.patch(
				'/:organizationId/members/:memberId',
				async ({ request, params, body, erp }) => {
					const member = await organizationService.updateMemberRole(
						request.headers,
						params.organizationId,
						params.memberId,
						body,
						memberAssignmentContext(erp),
						actorFrom(erp, request),
					);
					return ok({ id: member.id, role: member.role });
				},
				{
					params: memberIdParamsSchema,
					body: updateMemberRoleSchema,
					erp: { session: 'required', permission: ['member:update'] },
					detail: routeDoc({
						summary: 'Change the roles of a member',
						description:
							'Replaces the whole role list of a member through Better Auth (`member` is always kept). A role the member already holds may stay even above the caller\'s tier (an owner demoting another owner, an HR user keeping `hr`); a newly added role must be within the caller\'s tier: `owner` only for an owner, `hr` only for an owner or an application admin. Demoting the last owner is refused. Audited as `member.roleChanged` with the old and new roles. Returns the member id and the stored roles.',
						permission: ['member:update'],
						params: memberIdParamsSchema,
						body: updateMemberRoleSchema,
						response: organizationMemberRoleSchema,
						errors: {
							403: 'A newly added role is above the caller\'s tier (`organization.roleNotAssignable`)',
							404: `${ORGANIZATION_NOT_FOUND}, or the member does not belong to it (\`organization.memberNotFound\`). Better Auth refusing the change is also reported as \`organization.memberNotFound\``,
							409: 'The change would leave the organization without an owner (`organization.lastOwner`)',
						},
					}),
				},
			)
			// Members: remove
			.delete(
				'/:organizationId/members/:memberId',
				async ({ request, params, erp }) => {
					await organizationService.removeMember(
						request.headers,
						params.organizationId,
						params.memberId,
						actorFrom(erp, request),
					);
					return ok(null);
				},
				{
					params: memberIdParamsSchema,
					erp: { session: 'required', permission: ['member:delete'] },
					detail: routeDoc({
						summary: 'Remove a member',
						description:
							'Removes the member from the organization through Better Auth. Removing the last owner is refused. Audited as `member.removed`. Answers 200 with `data: null`.',
						permission: ['member:delete'],
						params: memberIdParamsSchema,
						response: organizationEmptySchema,
						errors: {
							404: `${ORGANIZATION_NOT_FOUND}, or the member does not belong to it (\`organization.memberNotFound\`). Better Auth refusing the removal is also reported as \`organization.memberNotFound\``,
							409: 'The member is the last owner (`organization.lastOwner`)',
						},
					}),
				},
			);
	}
}
