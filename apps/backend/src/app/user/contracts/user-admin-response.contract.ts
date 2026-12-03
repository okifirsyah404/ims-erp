import { z } from 'zod';
import { docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the account administration routes (`/admin/users`) as
 * `/docs` publishes them.
 *
 * @remarks
 * The controller checks each against the service's return type with
 * `AssertDoc<DocFits<.>>`. Nothing here validates a response.
 */

/** `data[]` of `GET /admin/users`: one account with its active memberships (no credential columns). */
export const adminUserSchema = z
	.object({
		id: docUserId('User id'),
		name: z.string().describe('Display name'),
		email: z.string().describe('Sign-in email'),
		username: z.string().nullable().describe('Unique username'),
		displayUsername: z.string().nullable().describe('Username as the user typed it'),
		phone: z.string().nullable().describe('Contact phone in international format'),
		image: z.string().nullable().describe('Short-lived presigned URL of the avatar (never the storage key); null when there is none'),
		role: z.string().nullable().describe('Application role(s), comma-joined when the account holds several'),
		status: z.string().nullable().describe('Account lifecycle: `pending` (invited, not claimed), `active`, `deactivated`'),
		banned: z.boolean().nullable().describe('True while the account is banned'),
		createdAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the account is soft-deleted (listed only with `includeDeleted=true`)').nullable(),
		joinedAt: docTimestamp('When the invitation was claimed; null for a pending account').nullable(),
		organizations: z
			.array(
				z.object({
					id: z.string().describe('Organization id'),
					name: z.string().describe('Organization name'),
					role: z.string().describe('Roles of the membership, comma-joined (e.g. `member,finance`)'),
				}),
			)
			.describe('Active organization memberships'),
	})
	.meta({ id: 'UserAdminRow' })
	.describe('An account as the administration list shows it');

/** `data` of `PATCH /admin/users/:userId/roles`: the membership after the change. */
export const memberRoleChangeSchema = z.object({
	id: z.string().describe('Id of the membership (`auth.members`)'),
	role: z.string().describe('The roles now held in the organization, comma-joined'),
});
