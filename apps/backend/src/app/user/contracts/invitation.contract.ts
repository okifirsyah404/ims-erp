import { z } from 'zod';
import { claimPersonalDataSchema } from './invitation-claim.port';
import {
	employmentTypeSchema,
	erpRoleNames,
	organizationRoleSchema,
} from '@ims-erp/common';
import { isValidPhoneNumber } from 'libphonenumber-js/min';

/**
 * Request/response contracts for the user-management invitation API.
 *
 * @remarks
 * Parsed at the controller boundary before any service call. The unified
 * invitation pipeline covers both paths:
 * - app-admin invite: `{ name, email }` — pre-creates a user with no
 *   organization, app role `user`.
 * - org invite: `{ email, organizationRoles }` — pre-creates a user and (on
 *   claim) attaches the organization membership with the chosen roles from
 *   the closed ERP role enum (defaults to `member` when omitted), stored
 *   comma-joined (Better Auth multi-role convention, ERP-0041).
 */

/** Path parameter shared by all id-targeted invitation routes. */
export const invitationIdParamsSchema = z.object({
	invitationId: z.string().min(1).describe('Invitation id'),
});
export type TInvitationIdParams = z.infer<typeof invitationIdParamsSchema>;

/**
 * Body for creating invitation(s). A single object or an array (bulk, cap
 * 100). `name` is required on both paths: it prefills the pre-created user
 * and the claim profile form, and it is what the invitation email greets.
 */
const invitationInputBase = z.object({
	email: z.email().max(320).describe('Address the invitation link is sent to'),
	/** Prefills the pre-created user and the claim profile form. */
	name: z.string().min(1).max(120).describe('Invitee name; prefills the pre-created user and the claim form, and greets the email'),
	/** Org path only: target organization. Required when organizationRoles is set. */
	organizationId: z.string().min(1).optional().describe('Organization the invitee joins on claim. A caller who is not an application admin is always pinned to the selected organization'),
	/**
	 * Org path only: target roles from the closed ERP role enum. Optional —
	 * the service defaults to `['member']` on the org path. Stored
	 * comma-joined; duplicates removed, order preserved.
	 */
	organizationRoles: z.array(organizationRoleSchema).min(1).max(erpRoleNames.length).optional().describe('Organization roles granted on claim (closed ERP role enum); `member` is always added. `owner` is never invitable; `admin` and `hr` depend on the caller tier'),
	/** Bulk-file convenience: resolve the target org by its unique slug
	 * instead of a UUID. Ignored when `organizationId` is present. */
	organizationSlug: z.string().min(1).max(120).optional().describe('Organization slug, used when `organizationId` is absent (bulk-file convenience)'),
	/**
	 * Employee profile created alongside the invitation (ERP-0034): the invite
	 * pipeline always inserts an `hr.employees` row, so the caller may choose
	 * permanent vs. temporary here instead of accepting the `permanent`
	 * default. Absent = `permanent`.
	 */
	employmentType: employmentTypeSchema.optional().describe('Employment type of the employee record created with the invitation (`permanent` when omitted)'),
});

export const createInvitationSchema = z.union([
	invitationInputBase,
	z.array(invitationInputBase).min(1).max(100),
]);
export type TCreateInvitationInput = z.infer<typeof invitationInputBase>;
export const invitationQuerySchema = z.object({
	status: z.enum(['pending', 'accepted', 'cancelled', 'expired']).optional().describe('Exact invitation status'),
	organizationId: z.string().min(1).optional().describe('Organization filter (ignored for callers who are not application admins: they always see their selected organization)'),
	email: z.string().min(1).optional().describe('Case-insensitive partial match on the invited email'),
});
export type TInvitationQuery = z.infer<typeof invitationQuerySchema>;

/** Query of the bulk-invite template download (documentation of what the handler reads from the URL). */
export const invitationTemplateQuerySchema = z.object({
	format: z.enum(['xlsx', 'csv']).optional().describe('File format; any other value gives `xlsx`'),
});

/** Path of the public claim routes (documentation of `params.token`; the service validates the token). */
export const claimTokenParamsSchema = z.object({
	token: z.string().describe('The single-use token from the invitation link'),
});

/**
 * Phone numbers are stored as E.164 (`+6281234567890`) so the unique index
 * and the planned phone login see one canonical form per subscriber.
 *
 * @remarks
 * The claim form normalizes before submitting, but the backend re-parses:
 * the browser is not a trust boundary. A number without a country prefix is
 * rejected rather than guessed - the caller picked the country explicitly.
 */
const e164PhoneSchema = z
	.string()
	.min(6)
	.max(20)
	.transform((value) => value.replace(/[\s()\-]/g, ''))
	.refine(
		(value) => value.startsWith('+') && isValidPhoneNumber(value),
		'Enter a valid phone number in international format',
	);

/**
 * Public claim body (form 1). No token in the body — the token travels in
 * the URL path and is validated before these fields are ever parsed.
 */
export const claimInvitationSchema = z.object({
	username: z
		.string()
		.min(3)
		.max(30)
		.regex(
			// Better Auth's username plugin (library default validator) accepts
			// alphanumerics + underscore only — no dashes, or the claim fails
			// downstream with a confusing "Username is invalid".
			/^[a-zA-Z0-9_]+$/,
			'Use 3-30 letters, numbers or underscores',
		)
		.describe('Chosen username: 3 to 30 letters, digits or underscores; must be free'),
	password: z.string().min(8).max(72).describe('Chosen password, 8 to 72 characters'),
	phone: e164PhoneSchema.describe('Phone number in international format (`+6281234567890`); must not be used by another account'),
	/** ERP-0121: the invitee's personal data, stored by the HR module. */
	personal: claimPersonalDataSchema.describe('Personal data of the invitee, stored by the HR module. Not sent for an investor invitation'),
});
export type TClaimInvitation = z.infer<typeof claimInvitationSchema>;

/**
 * ERP-0254 (G19): the investor portal claim asks username, password and phone
 * only; the personal data of the staff claim does not apply.
 */
export const claimInvestorInvitationSchema = claimInvitationSchema.omit({ personal: true });

/** Username availability query. */
export const usernameAvailableQuerySchema = z.object({
	username: claimInvitationSchema.shape.username,
});
