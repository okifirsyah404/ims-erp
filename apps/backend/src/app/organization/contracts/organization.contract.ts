import { z } from 'zod';
import { erpRoleNames } from '@ims-erp/common';

/**
 * Request/response contracts for the organization module's first-party API.
 *
 * @remarks
 * Organizations and members are Better Auth–owned rows (`auth.organizations`,
 * `auth.members`). Mutations flow through the Better Auth organization API
 * (via the auth gateway) while `deletedAt` soft-delete state is owned by the
 * organization repository — mirroring the user module split.
 */

/** Roles assignable to a member, straight from the shared role catalog. */
export const memberRoleSchema = z.enum(erpRoleNames);
/** Parsed {@link memberRoleSchema}. */
export type TMemberRole = z.infer<typeof memberRoleSchema>;

/**
 * Member role list: one or more closed-enum roles, stored comma-joined on
 * `auth.members.role` (Better Auth multi-role convention, ERP-0041).
 */
export const memberRolesSchema = z
	.array(memberRoleSchema)
	.min(1)
	.max(erpRoleNames.length);
/** Parsed {@link memberRolesSchema}. */
export type TMemberRoles = z.infer<typeof memberRolesSchema>;

/**
 * One nested-user row on organization creation. An email that belongs to a
 * live active user joins the new organization directly (`added`); any other
 * email runs the existing invitation pipeline (`invited`) and receives the
 * roles on claim.
 */
export const createOrganizationUserSchema = z.object({
	email: z.email().max(320),
	/** Prefills the pre-created user and the claim profile form. */
	name: z.string().min(1).max(120),
	roles: memberRolesSchema,
});
/** Parsed {@link createOrganizationUserSchema}. */
export type TCreateOrganizationUser = z.infer<typeof createOrganizationUserSchema>;

/** Body for creating an organization. `slug` must be kebab-case. */
export const createOrganizationSchema = z
	.object({
		name: z.string().min(1).max(200).describe('Display name'),
		slug: z
			.string()
			.min(1)
			.max(100)
			.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase alphanumeric and dashes')
			.describe('Unique kebab-case slug; cannot change later'),
		logo: z.string().url().max(2048).nullish().describe('Logo URL'),
		/**
		 * Optional free-text description. Trimmed here so a whitespace-only
		 * value becomes `null`; the DB column has no length limit, so the 2000
		 * cap is a boundary rule that can be widened without a migration.
		 */
		description: z
			.string()
			.trim()
			.max(2000)
			.transform((value) => (value.length > 0 ? value : null))
			.nullish(),
		metadata: z.record(z.string(), z.unknown()).nullish(),
		/**
		 * Users to attach at creation: existing active users become members
		 * immediately, unknown emails are invited through the unified
		 * pipeline. Emails must be unique within the request (the creator's
		 * own email is skipped — they already become owner).
		 */
		users: z.array(createOrganizationUserSchema).max(100).optional(),
		/** Deliver invitation emails for the invited rows (default true). */
		sendInvites: z.boolean().optional(),
	})
	.refine(
		(v) =>
			!v.users ||
			new Set(v.users.map((u) => u.email.toLowerCase())).size ===
				v.users.length,
		{ message: 'Duplicate email in users' },
	);
/** Parsed {@link createOrganizationSchema}. */
export type TCreateOrganization = z.infer<typeof createOrganizationSchema>;

/** Per-user outcome of the nested-users create flow (isolated per row). */
export type TOrganizationCreateUserOutcome =
	| { email: string; status: 'added'; memberId: string }
	| { email: string; status: 'invited'; invitationId: string }
	| { email: string; status: 'skipped'; reason: string }
	| { email: string; status: 'failed'; error: string };

/** Response of the create flow: the organization plus per-user outcomes. */
export type TCreateOrganizationResult = {
	organization: {
		id: string;
		name: string;
		slug: string;
		logo: string | null;
		/** `null` when unset (or when only whitespace was submitted). */
		description: string | null;
	};
	members: TOrganizationCreateUserOutcome[];
};

/**
 * Body for partial organization updates. At least one field is required;
 * `slug` is intentionally immutable after creation.
 */
export const updateOrganizationSchema = z
	.object({
		name: z.string().min(1).max(200).optional().describe('New display name'),
		logo: z.string().url().max(2048).nullish().describe('Logo URL'),
		/** Trimmed; an empty string clears the description (`null`). */
		description: z
			.string()
			.trim()
			.max(2000)
			.transform((value) => (value.length > 0 ? value : null))
			.nullish(),
		metadata: z.record(z.string(), z.unknown()).nullish().describe('Free-form metadata object'),
	})
	.refine(
		(v) =>
			v.name !== undefined ||
			v.logo !== undefined ||
			v.description !== undefined ||
			v.metadata !== undefined,
		{ message: 'At least one field is required' },
	);
/** Parsed {@link updateOrganizationSchema}. */
export type TUpdateOrganization = z.infer<typeof updateOrganizationSchema>;

/**
 * Organization listing query. `includeDeleted` is a string enum because it
 * arrives as a query parameter; it is transformed to a real boolean.
 */
export const organizationQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, at most 100'),
	includeDeleted: z
		.enum(['true', 'false'])
		.transform((value) => value === 'true')
		.optional()
		.describe('`true` also lists soft-deleted organizations; default `false`'),
});
/** Parsed {@link organizationQuerySchema}. */
export type TOrganizationQuery = z.infer<typeof organizationQuerySchema>;

/** Path parameters identifying an organization by id. */
export const organizationIdParamsSchema = z.object({
	organizationId: z.string().min(1).describe('Organization id'),
});

/**
 * Member listing query: pagination plus an optional role filter that matches
 * any member whose comma-joined role list contains the value, and an optional
 * `userId` filter that returns only that user's membership (M12-14).
 */
export const memberQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, at most 100'),
	role: memberRoleSchema.optional().describe('Only members whose role list contains this role'),
	userId: z.string().min(1).max(64).optional().describe('Only the membership of this user (at most one row)'),
});
/** Parsed {@link memberQuerySchema}. */
export type TMemberQuery = z.infer<typeof memberQuerySchema>;

/** Body for adding a member to an organization. */
export const addMemberSchema = z.object({
	userId: z.string().min(1).describe('Id of the existing user to add'),
	roles: memberRolesSchema.describe('Roles to grant. `member` is always added; the caller may grant only the roles of their own tier (`owner` only when the caller is an owner, `hr` only when the caller is an owner or application admin)'),
});
/** Parsed {@link addMemberSchema}. */
export type TAddMember = z.infer<typeof addMemberSchema>;

/** Body for changing a member's roles (full comma-joined overwrite). */
export const updateMemberRoleSchema = z.object({
	roles: memberRolesSchema.describe('The complete new role list (replaces the old one). `member` is always kept. A role the member already holds may be left in place; a new role must be within the caller\'s tier'),
});
/** Parsed {@link updateMemberRoleSchema}. */
export type TUpdateMemberRole = z.infer<typeof updateMemberRoleSchema>;

/** Path parameters identifying one member within an organization. */
export const memberIdParamsSchema = z.object({
	organizationId: z.string().min(1).describe('Organization id'),
	memberId: z.string().min(1).describe('Member id (the `id` of a member row, not the user id)'),
});

/** Member row joined with the user's identity fields for display. */
export type TOrganizationMember = {
	id: string;
	organizationId: string;
	userId: string;
	role: string;
	createdAt: Date;
	user: {
		name: string;
		email: string;
		image: string | null;
	} | null;
};
