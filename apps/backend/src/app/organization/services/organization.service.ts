import { inject, injectable } from 'tsyringe';
import type { TOrganizationSelect } from '@drizzle/schemas/auth.schema';
import { TPaginationResult } from '@ims-erp/common';
import { presignObjectUrl } from '@providers/s3/s3';
import { OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import type { IObjectStorage } from '@providers/s3/object-storage';
import { fileBytes, toWebp, UnsupportedImageError } from '@utils/image.util';
import { dispatchOrgLogoGeneration } from '../queues/org-logo.queue';
import { OrganizationImageInvalidError } from '../utils/organization-image';
import { organizationImageObjectKey } from '../constants/image-keys';
import { seedOrganizationRoles } from '../../../../database/seeders/seed/organization-roles.seeder';
import type {
	IOrganizationAuthGateway,
	TGatewayFullOrganization,
} from '../contracts/organization-auth.gateway.interface';
import type {
	IOrganizationRepository,
	TMemberPaginationRequest,
	TOrganizationPaginationRequest,
	TOrganizationWithCounts,
} from '../contracts/organization.repository.interface';
import type {
	TAddMember,
	TCreateOrganization,
	TCreateOrganizationResult,
	TOrganizationMember,
	TUpdateMemberRole,
	TUpdateOrganization,
} from '../contracts/organization.contract';
import {
	ORGANIZATION_AUTH_GATEWAY_TOKEN,
	ORGANIZATION_REPOSITORY_TOKEN,
} from '../constants/di';
import { INVITATION_SERVICE_TOKEN } from '@app/user/constants/di';
import type {
	InvitationService,
	TActor,
} from '@app/user/services/invitation.service';
import { EXPORTED_NOTIFICATION_SERVICE_TOKEN } from '@app/notification/constants/di';
import type { ExportedNotificationService } from '@app/notification/services/exported-notification.service';
import { USER_MANAGEMENT_REPOSITORY_TOKEN } from '@app/user/constants/di';
import type { IUserManagementRepository } from '@app/user/contracts/user-management.repository.interface';
import { AUDIT_SERVICE_TOKEN } from '@app/audit/constants/di';
import type { AuditService } from '@app/audit/services/audit.service';
import {
	LastOrganizationError,
	LastOwnerError,
	MemberNotFoundError,
	MemberRoleNotAssignableError,
	OrganizationAlreadyDeletedError,
	OrganizationAlreadyExistsError,
	OrganizationNotDeletedError,
	OrganizationNotFoundError,
	OrganizationSlugTakenError,
} from '../errors/organization.errors';
import type { TMemberRole } from '../contracts/organization.contract';
import {
	assignableOrganizationRoles,
	findUnassignableRoles,
	parseRoleList,
	withBaseMemberRole,
} from '@ims-erp/common';

/**
 * Who is assigning roles, for the tier check in member management.
 *
 * @remarks
 * Derived by the controller from the guard-resolved session: the caller's own
 * organization roles plus the platform-admin flag (which administers every
 * organization, ADR-0007). Never read from client input.
 */
export type TMemberAssignmentContext = {
	callerRoles: readonly string[];
	isPlatformAdmin: boolean;
};

/**
 * Organization module service.
 *
 * @remarks
 * Supports multiple organizations inside one company (ADR-0007). Organization
 * creation is restricted to application admins at the HTTP boundary and the
 * Better Auth plugin options; this service owns the cross-organization rules:
 * every created organization receives the per-organization role catalog, the
 * last remaining organization cannot be deleted, and all organization DELETEs
 * are soft deletes (Better Auth's own hard delete is never used). The
 * last-owner invariant is guarded for member mutations, and
 * membership/profile mutations flow through the Better Auth gateway.
 */
@injectable()
export class OrganizationService {
	constructor(
		@inject(ORGANIZATION_REPOSITORY_TOKEN)
		private readonly repository: IOrganizationRepository,
		@inject(ORGANIZATION_AUTH_GATEWAY_TOKEN)
		private readonly gateway: IOrganizationAuthGateway,
		@inject(INVITATION_SERVICE_TOKEN)
		private readonly invitations: InvitationService,
		@inject(USER_MANAGEMENT_REPOSITORY_TOKEN)
		private readonly users: IUserManagementRepository,
		@inject(OBJECT_STORAGE_TOKEN)
		private readonly storage: IObjectStorage,
		/**
		 * Cross-module producer entry point (ERP-0047). Resolved lazily; the
		 * notification module never calls back into this one.
		 */
		@inject(EXPORTED_NOTIFICATION_SERVICE_TOKEN)
		private readonly notifications: ExportedNotificationService,
		/**
		 * Audit ledger (P7-1): member role changes and removals. Optional last
		 * argument like the transaction runner: the container always provides
		 * it; only hand-built unit tests run without one.
		 */
		@inject(AUDIT_SERVICE_TOKEN)
		private readonly audit?: AuditService,
	) {}

	/**
	 * Creates an organization and verifies the closed role enum.
	 *
	 * @param headers - Caller headers; Better Auth enforces
	 * `allowUserToCreateOrganization` (application admin) and activates the
	 * new organization for that session
	 * @param input - Organization profile, optional nested users, and the
	 * creator to register as `owner`
	 * @param actor - Audit actor for the invitation pipeline
	 * @param creatorEmail - The creator's own email; a nested-user row with
	 * this email is skipped (the creator already becomes owner)
	 *
	 * @throws {OrganizationAlreadyExistsError} Always: the ERP uses exactly one
	 * company (K12, M12-2), so no organization can be created here
	 *
	 * @remarks
	 * Enum verification is best-effort: a failure there must not orphan an
	 * organization that Better Auth has already created. Roles are a closed
	 * code catalog (`erpRoleNames`/`erpRoleGrants` in `@ims-erp/common`), so
	 * no per-organization provisioning is required.
	 *
	 * Nested users are per-item isolated (ERP-0041): an email belonging to a
	 * live active user joins directly through the auth gateway (`added`);
	 * any other email runs the unified invitation pipeline (`invited`),
	 * which pre-creates the pending user and delivers the email unless
	 * `sendInvites` is false. A failed row is reported and the rest still
	 * run — the organization itself is never rolled back.
	 */
	async createOrganization(
		headers: Headers,
		input: TCreateOrganization & { creatorUserId?: string },
		actor?: TActor,
		creatorEmail?: string,
	): Promise<TCreateOrganizationResult> {
		if (this.singleOrganizationOnly()) throw new OrganizationAlreadyExistsError();
		const created = await this.gateway.createOrganization({
			name: input.name,
			slug: input.slug,
			logo: input.logo ?? undefined,
			description: input.description ?? undefined,
			metadata: input.metadata ?? undefined,
			userId: input.creatorUserId,
			headers,
		});
		// ponytail: fire-and-forget — enum provisioning must not block the
		// create response (CI runs without Postgres; connection retries would
		// stall tests). Upgrade path: inject a drizzle client token so the
		// seeder resolves in tests and awaits properly in prod.
		void this.provisionRoles(created.id);
		const row = await this.repository.findById(created.id);
		if (!row) throw new OrganizationNotFoundError();

		// ERP-0047: the creator hears about the organization they just made.
		// Awaited, not fire-and-forget: `notify` is enqueue-only and never
		// throws, so this costs one Redis round-trip and no failure mode.
		if (input.creatorUserId) {
			await this.notifications.notify({
				userIds: [input.creatorUserId],
				templateCode: 'org.org_created',
				variables: { organizationName: row.name },
				tags: [row.name],
				sourceType: 'organization',
				sourceId: row.id,
			});
		}

		// Fire-and-forget DiceBear fallback logo: skipped by the worker when
		// the client already uploaded a real logo, or the org got deleted.
		// Must not block the create response either (CI has no Redis).
		void dispatchOrgLogoGeneration({ id: row.id, slug: row.slug }).catch(
			(error) =>
				console.error('[organization] logo dispatch failed', row.id, error),
		);

		const members: TCreateOrganizationResult['members'] = [];
		for (const user of input.users ?? []) {
			members.push(
				await this.attachCreateUser(row.id, user, {
					actor,
					creatorEmail,
					sendInvites: input.sendInvites !== false,
					organizationName: row.name,
				}).catch((error: unknown) => ({
					email: user.email,
					status: 'failed' as const,
					error: error instanceof Error ? error.message : String(error),
				})),
			);
		}

		return {
			organization: {
				id: row.id,
				name: row.name,
				slug: row.slug,
				logo: row.logo ?? null,
				description: row.description ?? null,
			},
			members,
		};
	}

	/**
	 * Single-organization rule (K12, M12-2): this ERP serves exactly one
	 * company, so creating another organization is closed for every caller.
	 *
	 * @remarks
	 * The first organization is provisioned by the seeder, which calls Better
	 * Auth with an explicit `userId` (a system action that skips
	 * `allowUserToCreateOrganization`) and never reaches this method.
	 *
	 * @returns Always `true` while the rule holds
	 */
	private singleOrganizationOnly(): boolean {
		return true;
	}

	/**
	 * Attaches one nested user to a freshly created organization: existing
	 * active user → direct membership through the auth gateway (`added`);
	 * otherwise → the unified invitation pipeline (`invited`), which
	 * pre-creates the pending user and (unless `sendInvites` is false)
	 * delivers the email. The creator's own email is skipped: the creator
	 * already became owner at organization creation.
	 */
	private async attachCreateUser(
		organizationId: string,
		user: { email: string; name: string; roles: TMemberRole[] },
		context: {
			actor?: TActor;
			creatorEmail?: string;
			sendInvites: boolean;
			/** Display name for the notification tag and variables. */
			organizationName: string;
		},
	): Promise<TCreateOrganizationResult['members'][number]> {
		if (
			context.creatorEmail &&
			user.email.toLowerCase() === context.creatorEmail.toLowerCase()
		) {
			return { email: user.email, status: 'skipped', reason: 'creator' };
		}
		if (!context.actor) {
			return {
				email: user.email,
				status: 'skipped',
				reason: 'no actor context',
			};
		}
		const activeUser = await this.users.findActiveByEmail(user.email);
		if (activeUser) {
			const member = await this.gateway.addMember({
				organizationId,
				userId: activeUser.id,
				// Every member carries the base `member` role (P7-4).
				roles: withBaseMemberRole(user.roles),
			});
			await this.notifyMemberAdded(
				activeUser.id,
				context.organizationName,
				user.roles,
				member.id,
			);
			return { email: user.email, status: 'added', memberId: member.id };
		}
		const result = await this.invitations.invite(
			{
				email: user.email,
				name: user.name,
				organizationId,
				organizationRoles: user.roles,
			},
			context.actor,
			context.sendInvites,
		);
		return {
			email: user.email,
			status: 'invited',
			invitationId: result.invitation.id,
		};
	}

	/**
	 * Verifies the closed organization-role enum type for a new organization.
	 *
	 * @remarks
	 * Best-effort by design: a failure here must not orphan an organization
	 * that Better Auth has already created. Roles are a closed enum; the
	 * guardian seeder only ensures the Postgres enum type
	 * `auth.organization_role` exists and carries every catalog value.
	 */
	private async provisionRoles(organizationId: string): Promise<void> {
		try {
			await seedOrganizationRoles();
		} catch (error) {
			console.error(
				`[organization] role enum provisioning failed for ${organizationId}`,
				error,
			);
		}
	}

	/**
	 * Organizations the caller belongs to, with logo presigned and the caller's
	 * own role string (comma-joined, ADR-0007 multi-role).
	 */
	async listMyOrganizations(
		userId: string,
	): Promise<{ id: string; name: string; slug: string; logo: string | null; role: string }[]> {
		const rows = await this.repository.findMembershipsForUser(userId);
		return rows.map(({ organization, role }) => ({
			id: organization.id,
			name: organization.name,
			slug: organization.slug,
			logo: organization.logo ? presignObjectUrl(organization.logo) : null,
			role,
		}));
	}

	/**
	 * Paginated organization listing (soft-deleted excluded unless asked).
	 *
	 * @remarks
	 * `logo` is presigned here: the column stores an object key (never an
	 * expiring URL), but a list card renders the image directly, and a client
	 * cannot sign. Same convention as member avatars in
	 * {@link listMembers}.
	 */
	async listOrganizations(
		request: TOrganizationPaginationRequest,
	): Promise<TPaginationResult<TOrganizationWithCounts>> {
		const page = await this.repository.paginate(request);
		return {
			...page,
			data: page.data.map((row) => ({
				...row,
				logo: row.logo ? presignObjectUrl(row.logo) : null,
			})),
		};
	}

	/**
	 * Fetches one organization by id.
	 *
	 * @throws OrganizationNotFoundError when absent or soft-deleted
	 */
	async getOrganization(id: string): Promise<TOrganizationSelect> {
		const row = await this.repository.findById(id);
		if (!row || row.deletedAt) throw new OrganizationNotFoundError();
		return row;
	}

	/**
	 * Updates profile fields through the Better Auth gateway.
	 *
	 * @remarks
	 * The caller's headers are forwarded so Better Auth enforces its
	 * organization-level permission check before mutating.
	 *
	 * @throws OrganizationNotFoundError when absent or soft-deleted
	 */
	async updateOrganization(
		headers: Headers,
		organizationId: string,
		input: TUpdateOrganization,
	): Promise<TOrganizationSelect> {
		await this.ensureActive(organizationId);
		await this.gateway.updateOrganization(headers, {
			organizationId,
			data: {
				name: input.name,
				logo: input.logo ?? undefined,
				description: input.description,
				metadata: input.metadata ?? undefined,
			},
		});
		// Better Auth writes the row itself, so the repository never sees the
		// write — drop the cached read or `findById` serves the old row for
		// the full TTL.
		await this.repository.invalidateCache(organizationId);
		const row = await this.repository.findById(organizationId);
		if (!row) throw new OrganizationNotFoundError();
		return row;
	}

	/**
	 * Soft delete. Never calls Better Auth's hard-delete endpoint — the row
	 * (and its membership history) stays for audit purposes.
	 *
	 * @param headers - Caller headers, used to release a session pinned to
	 * the deleted organization
	 *
	 * @throws LastOrganizationError when this is the final live organization
	 *
	 * @remarks
	 * Because the delete is soft, Better Auth's own `deleteOrganization`
	 * never runs — and that is the endpoint which clears a session's
	 * `activeOrganizationId`. Members left pointing at a soft-deleted
	 * organization would 403 on every organization-scoped route with no
	 * recovery path, so the caller's active organization is unset here. Other
	 * members are released on their next session creation
	 * (`sessionAutoActivateOrganizationHook`).
	 */
	async deleteOrganization(
		headers: Headers,
		organizationId: string,
	): Promise<void> {
		const row = await this.ensureActive(organizationId);
		if ((await this.repository.countActive()) <= 1) {
			throw new LastOrganizationError();
		}
		await this.repository.softDelete(row.id);
		// Best-effort: a failure here must not resurrect the deleted row.
		if (headers.get('cookie')) {
			await this.gateway.setActive(headers, null).catch(() => undefined);
		}
	}

	/**
	 * Restores a soft-deleted organization.
	 *
	 * @throws OrganizationNotFoundError when the row is absent
	 * @throws OrganizationNotDeletedError when the row is not deleted
	 */
	async restoreOrganization(organizationId: string): Promise<void> {
		const row = await this.repository.findById(organizationId);
		if (!row) throw new OrganizationNotFoundError();
		if (!row.deletedAt) throw new OrganizationNotDeletedError();
		await this.repository.restore(row.id);
	}

	/**
	 * Replaces (or, with `null`, removes) the organization profile image.
	 * Any supported image format is accepted and normalised to WebP on the
	 * server (downscaled to 512px), so a client without a WebP encoder — or an
	 * iPhone HEIC photo — still works. The object key is stored in
	 * `auth.organizations.logo` and presigned on read, never a stored URL
	 * (ERP-0041).
	 *
	 * @param headers - Caller headers; Better Auth enforces `organization:update`
	 * @param file - The uploaded image, or `null` to clear it
	 *
	 * @throws OrganizationImageInvalidError when the bytes are not a decodable image
	 */
	async setImage(
		headers: Headers,
		organizationId: string,
		file: File | null,
	): Promise<{ id: string; imageKey: string | null }> {
		await this.ensureActive(organizationId);
		let imageKey: string | null = null;
		if (file) {
			let webp: Buffer;
			try {
				webp = await toWebp(await fileBytes(file));
			} catch (error) {
				if (error instanceof UnsupportedImageError) {
					throw new OrganizationImageInvalidError();
				}
				throw error;
			}
			await this.storage.put(
				organizationImageObjectKey(organizationId),
				webp,
				'image/webp',
			);
			imageKey = organizationImageObjectKey(organizationId);
		}
		// Direct repository write (Better Auth's logo column is mirrored by
		// this module's read path; no caller-session mutation is needed).
		await this.repository.setLogo(organizationId, imageKey);
		return { id: organizationId, imageKey };
	}

	/**
	 * Presigned GET URL of the organization profile image, or `null` when
	 * none was uploaded yet.
	 */
	async getImage(organizationId: string): Promise<string | null> {
		const row = await this.ensureActive(organizationId);
		return row.logo ? presignObjectUrl(row.logo) : null;
	}

	/**
	 * Role string of a user's membership, or `null` when not a member.
	 *
	 * @remarks
	 * Exported for other modules' record rules (ADR-0011 step 3b: a lead may
	 * only be assigned to a member of the caller's organization).
	 */
	getMemberRole(organizationId: string, userId: string): Promise<string | null> {
		return this.repository.findMemberRole(organizationId, userId);
	}

	/**
	 * Paginated member list joined with user identity fields.
	 *
	 * @remarks
	 * `user.image` stores an S3 object key, never a URL — remapped to a
	 * short-lived presigned GET URL here (same convention as
	 * `UserService.withPresignedAvatar`), so the browser can actually load
	 * the avatar.
	 */
	async listMembers(
		organizationId: string,
		request: TMemberPaginationRequest,
	): Promise<TPaginationResult<TOrganizationMember>> {
		const page = await this.repository.paginateMembers(organizationId, request);
		return {
			...page,
			data: page.data.map((member) => ({
				...member,
				user: member.user
					? {
							...member.user,
							image: member.user.image ? presignObjectUrl(member.user.image) : null,
						}
					: null,
			})),
		};
	}

	/**
	 * Adds a member through the Better Auth gateway.
	 *
	 * @throws OrganizationNotFoundError when the organization is absent or
	 * soft-deleted
	 * @throws MemberRoleNotAssignableError when a requested role sits above the
	 * caller's tier (`owner` is never granted this way)
	 */
	async addMember(
		headers: Headers,
		organizationId: string,
		input: TAddMember,
		assignment: TMemberAssignmentContext,
	): Promise<{ id: string }> {
		const organization = await this.ensureActive(organizationId);
		this.assertAssignableRoles(assignment, input.roles, []);
		const member = await this.gateway.addMember({
			organizationId,
			userId: input.userId,
			// Every member carries the base `member` role (P7-4).
			roles: withBaseMemberRole(input.roles),
		});
		await this.notifyMemberAdded(
			input.userId,
			organization.name,
			input.roles,
			member.id,
		);
		return member;
	}

	/**
	 * Changes a member's roles through the Better Auth gateway (full
	 * comma-joined overwrite).
	 *
	 * @remarks
	 * Demoting an owner is pre-checked here (last-owner protection) in
	 * addition to Better Auth's own check, so the failure surfaces as a
	 * typed domain error.
	 *
	 * @throws MemberNotFoundError when the member does not exist
	 * @throws LastOwnerError when demoting the last owner
	 * Audited as `member.roleChanged` with the old and new role lists
	 * (`meta.source = 'organization'`, P7-1). The entry is fire-and-forget
	 * and written after Better Auth accepted the change (OA5/OA6 revision
	 * 2026-11-29).
	 *
	 * @param actor - Audit actor from the guard-resolved session
	 * @returns The member id, the stored role list and the role list before
	 * the change (`previousRole`, for the caller's own audit entry)
	 * @throws MemberRoleNotAssignableError when a requested role sits above the
	 * caller's tier and the member does not already hold it
	 */
	async updateMemberRole(
		headers: Headers,
		organizationId: string,
		memberId: string,
		input: TUpdateMemberRole,
		assignment: TMemberAssignmentContext,
		actor: TActor,
	): Promise<{ id: string; role: string; previousRole: string }> {
		await this.ensureActive(organizationId);
		const member = await this.repository.findMemberById(organizationId, memberId);
		if (!member) throw new MemberNotFoundError();
		// An existing grant is not a new grant: the caller may leave a role in
		// place even when it sits above their tier (an owner demoting another
		// owner, org HR keeping `hr`), but may not create one.
		this.assertAssignableRoles(
			assignment,
			input.roles,
			parseRoleList(member.role),
		);
		if (this.isOwner(member.role) && !input.roles.includes('owner')) {
			await this.ensureNotLastOwner(organizationId, memberId);
		}
		// The base `member` role is always kept, even when the form does not
		// send it (P7-4).
		const joined = withBaseMemberRole(input.roles).join(',');
		const result = await this.gateway.updateMemberRole(headers, {
			organizationId,
			memberId,
			role: joined,
		});
		await this.audit?.record({
			actorUserId: actor.userId,
			actorEmail: actor.email,
			action: 'member.roleChanged',
			targetType: 'member',
			targetId: member.id,
			organizationId,
			meta: {
				source: 'organization',
				userId: member.userId,
				email: member.user?.email ?? null,
				oldRoles: parseRoleList(member.role),
				newRoles: parseRoleList(joined),
			},
			request: { ip: actor.ip, userAgent: actor.userAgent },
		});
		return { id: result.member.id, role: joined, previousRole: member.role };
	}

	/**
	 * Replaces the role list of a member identified by user id.
	 *
	 * @remarks
	 * The admin user surface (`PATCH /admin/users/:userId/roles`) knows the
	 * user, not the member row, so it resolves the member here and then runs
	 * the same path as {@link updateMemberRole}: one place for the role-tier
	 * ladder, the last-owner guard and the Better Auth write.
	 *
	 * @throws MemberNotFoundError when the user is not a member
	 */
	async updateMemberRolesByUser(
		headers: Headers,
		organizationId: string,
		userId: string,
		input: TUpdateMemberRole,
		assignment: TMemberAssignmentContext,
		actor: TActor,
	): Promise<{ id: string; role: string; previousRole: string }> {
		const member = await this.repository.findMemberByUser(organizationId, userId);
		if (!member) throw new MemberNotFoundError();
		return this.updateMemberRole(
			headers,
			organizationId,
			member.id,
			input,
			assignment,
			actor,
		);
	}

	/**
	 * Removes a member through the Better Auth gateway.
	 *
	 * @remarks
	 * Audited as `member.removed` (fire-and-forget, after Better Auth
	 * accepted the removal; P7-1, OA5/OA6 revision 2026-11-29).
	 *
	 * @param actor - Audit actor from the guard-resolved session
	 * @throws MemberNotFoundError when the member does not exist
	 * @throws LastOwnerError when removing the last owner
	 */
	async removeMember(
		headers: Headers,
		organizationId: string,
		memberId: string,
		actor: TActor,
	): Promise<void> {
		await this.ensureActive(organizationId);
		const member = await this.repository.findMemberById(organizationId, memberId);
		if (!member) throw new MemberNotFoundError();
		if (this.isOwner(member.role)) {
			await this.ensureNotLastOwner(organizationId, memberId);
		}
		await this.gateway.removeMember(headers, {
			organizationId,
			memberIdOrEmail: member.user?.email ?? memberId,
		});
		await this.audit?.record({
			actorUserId: actor.userId,
			actorEmail: actor.email,
			action: 'member.removed',
			targetType: 'member',
			targetId: member.id,
			organizationId,
			meta: {
				source: 'organization',
				userId: member.userId,
				email: member.user?.email ?? null,
				roles: parseRoleList(member.role),
			},
			request: { ip: actor.ip, userAgent: actor.userAgent },
		});
	}

	/**
	 * Tells a user they joined an organization (ERP-0047).
	 *
	 * @remarks
	 * The organization name is both the tag chip and the template variable, so
	 * the client can render localized copy from `templateCode` + `variables`.
	 * `sourceId` is the member row, which makes the enqueued job id
	 * deterministic: a retried request cannot double-notify.
	 */
	private notifyMemberAdded(
		userId: string,
		organizationName: string,
		roles: readonly string[],
		sourceId?: string,
	): Promise<void> {
		return this.notifications.notify({
			userIds: [userId],
			templateCode: 'org.member_added',
			variables: {
				organizationName,
				role: roles.join(', '),
			},
			tags: organizationName ? [organizationName] : [],
			sourceType: 'organization_member',
			sourceId,
		});
	}

	/**
	 * Loads the organization and asserts it exists and is not soft-deleted.
	 *
	 * @throws OrganizationNotFoundError otherwise
	 */
	private async ensureActive(
		organizationId: string,
	): Promise<TOrganizationSelect> {
		const row = await this.repository.findById(organizationId);
		if (!row || row.deletedAt) throw new OrganizationNotFoundError();
		return row;
	}

	/**
	 * Guards the last-owner invariant before a role change or removal.
	 *
	 * @throws LastOwnerError when the member is the only owner
	 */
	private async ensureNotLastOwner(
		organizationId: string,
		memberId: string,
	): Promise<void> {
		const owners = await this.repository.countOwners(organizationId);
		const member = await this.repository.findMemberById(organizationId, memberId);
		if (owners <= 1 && member && this.isOwner(member.role)) {
			throw new LastOwnerError();
		}
	}

	/**
	 * Whether the member's (possibly comma-joined) role list includes
	 * `owner`.
	 */
	private isOwner(role: string): boolean {
		return role.split(',').map((r) => r.trim()).includes('owner');
	}

	/**
	 * Rejects role assignments above the caller's tier.
	 *
	 * @remarks
	 * The shared ladder (`assignableOrganizationRoles`) is the single source of
	 * truth: the member-edit checkboxes render exactly this set, and Better
	 * Auth's own hooks only cover the endpoints reached through `auth.api`.
	 * `currentRoles` carries the target member's roles so keeping an existing
	 * grant is allowed while creating one above the caller's tier is not.
	 *
	 * @throws MemberRoleNotAssignableError when any requested role is illegal
	 */
	private assertAssignableRoles(
		assignment: TMemberAssignmentContext,
		requested: readonly string[],
		currentRoles: readonly string[],
	): void {
		const allowed = assignableOrganizationRoles(assignment.callerRoles, {
			isPlatformAdmin: assignment.isPlatformAdmin,
			currentRoles,
		});
		const illegal = findUnassignableRoles(requested, allowed);
		if (illegal.length > 0) {
			throw new MemberRoleNotAssignableError(illegal);
		}
	}
}

// Re-export for controller convenience.
export {
	LastOrganizationError,
	LastOwnerError,
	MemberNotFoundError,
	OrganizationAlreadyDeletedError,
	OrganizationAlreadyExistsError,
	OrganizationNotFoundError,
	OrganizationNotDeletedError,
	OrganizationSlugTakenError,
};
export type { TGatewayFullOrganization };
