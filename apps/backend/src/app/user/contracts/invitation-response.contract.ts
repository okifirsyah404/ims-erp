import { z } from 'zod';
import { USER_INVITATION_STATUSES, USER_INVITATION_TYPES } from '@drizzle/schemas/auth.schema';
import { docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the invitation routes (`/admin/invitations`, the public
 * claim flow and the username check) as `/docs` publishes them.
 *
 * @remarks
 * The controller checks the admin ones against the service's return type with
 * `AssertDoc<DocFits<.>>`. Nothing here validates a response.
 */

/** A row of `auth.user_invitations`, as the routes return it. */
export const invitationRecordSchema = z
	.object({
		id: z.string().describe('Invitation id'),
		type: z.enum(USER_INVITATION_TYPES).describe('`org` staff invitation into an organization; `investor` investor portal invitation; `app` legacy application invitation'),
		email: z.string().describe('Address the link was sent to'),
		name: z.string().nullable().describe('Invitee name'),
		organizationId: z.string().nullable().describe('Organization the invitee joins on claim'),
		orgRole: z.string().nullable().describe('Organization roles granted on claim, comma-joined (e.g. `member,finance`)'),
		tokenHash: z
			.string()
			.describe('SHA-256 of the emailed token, returned as stored (the raw token is never returned). Internal: clients must not rely on it'),
		status: z.enum(USER_INVITATION_STATUSES).describe('`pending` until claimed (`accepted`), cancelled by an admin (`cancelled`) or past its 3-day window (`expired`)'),
		invitedBy: docUserId('User who sent the invitation'),
		expiresAt: docTimestamp('When the link stops working (3 days after sending or the last resend)'),
		resentCount: z.number().int().describe('How many times the link was sent again'),
		deliveryFailed: z.boolean().describe('True when the email could not be delivered'),
		claimedAt: docTimestamp('When the invitation was claimed').nullable(),
		deletedAt: docTimestamp('Set when the invitation is soft-deleted').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
	})
	.meta({ id: 'InvitationRecord' })
	.describe('An invitation row. The emailed token itself is never stored or returned');

/** Outcome of inviting one person (the invitation service's result). */
const inviteOutcomeSchema = z.object({
	invitation: invitationRecordSchema,
	userId: docUserId('Id of the pending account created (or reused) for the invitee'),
	overwritten: z.boolean().describe('True when a pending invitation of the same email was reused: new token, old link invalid'),
});

/** The employee record created with an invitation: owned and shaped by the HR module. */
const invitedEmployeeSchema = z
	.record(z.string(), z.unknown())
	.describe('The employee record created together with the invitation, as the HR module returns it (open shape here)');

/** One invited person with the employee created for them. */
const invitedPersonSchema = z.object({
	ok: z.literal(true),
	email: z.string().describe('Invited email'),
	invitation: inviteOutcomeSchema,
	employee: invitedEmployeeSchema,
});

/** `data` of a bulk `POST /admin/invitations`: one outcome per input row, in input order. */
const bulkInviteSchema = z.object({
	results: z
		.array(
			z.union([
				invitedPersonSchema,
				z.object({
					ok: z.literal(false),
					email: z.string().describe('Email of the failed row'),
					error: z.string().describe('Message of the failure; the other rows are unaffected'),
				}),
			]),
		)
		.describe('One entry per row, in input order'),
	succeeded: z.number().int().describe('Rows invited'),
	failed: z.number().int().describe('Rows refused'),
});

/** `data` of `POST /admin/invitations`: one object for a single body, the bulk summary for an array body. */
export const inviteResponseSchema = z
	.union([invitedPersonSchema, bulkInviteSchema])
	.describe('A single object body gives the invited person; an array body gives the per-row summary');

/** `data` of `POST /invitations/claim/:token`. */
export const claimResultSchema = z.object({
	userId: docUserId('Id of the account that was activated'),
	organizationName: z.string().nullable().describe('Organization joined; null for an investor invitation'),
	next: z.string().describe('Where the app should go next: `/profile/complete` for staff, `/` for an investor'),
});

/** `data` of `GET /invitations/claim/:token`: only what the claim form needs. */
export const claimPreviewSchema = z.object({
	email: z.string().describe('Invited email (read-only context for the form)'),
	name: z.string().describe('Invitee name'),
	type: z.enum(USER_INVITATION_TYPES).describe('Invitation type; each web app refuses the types that are not its own'),
	phone: z.string().nullable().optional().describe('Phone prefilled from the investor record; present only for an investor invitation'),
});

/** `data` of `GET /username-availability`. */
export const usernameAvailabilitySchema = z.object({
	username: z.string().describe('The username that was checked'),
	available: z.boolean().describe('True when no account uses it'),
});
