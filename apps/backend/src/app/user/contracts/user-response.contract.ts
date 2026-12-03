import { z } from 'zod';
import { docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the self-service and account routes (`/users`) as
 * `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns; the controller checks each against
 * the service's return type with `AssertDoc<DocFits<.>>`. Nothing here
 * validates a response.
 */

/**
 * `data` of `GET /users/me`, `GET /users/:userId` and `POST /users/me/avatar`:
 * a row of `auth.users` (no credential columns live in that table) with the
 * avatar already turned into a presigned URL.
 */
export const userAccountSchema = z
	.object({
		id: docUserId('User id'),
		name: z.string().describe('Display name'),
		email: z.string().describe('Sign-in email'),
		emailVerified: z.boolean(),
		image: z
			.string()
			.nullable()
			.describe('Short-lived presigned URL of the avatar (never the storage key); null when the user has no avatar yet'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		role: z.string().nullable().describe('Application role(s), comma-joined when the account holds several (e.g. `admin`, `user`, `investor`)'),
		banned: z.boolean().nullable().describe('True while the account is banned (a soft-deleted account is banned too)'),
		banReason: z.string().nullable().describe('Why the account is banned (`deleted` for a soft delete)'),
		banExpires: docTimestamp('When the ban ends; null for a ban without expiry').nullable(),
		bio: z.string().nullable().describe('Short profile text'),
		username: z.string().nullable().describe('Unique username'),
		displayUsername: z.string().nullable().describe('Username as the user typed it'),
		deletedAt: docTimestamp('Set when the account is soft-deleted').nullable(),
		status: z.string().nullable().describe('Account lifecycle: `pending` (invited, not claimed), `active`, `deactivated`'),
		claimedAt: docTimestamp('When the invitation was claimed (joined the application)').nullable(),
		phone: z.string().nullable().describe('Contact phone in international format'),
		gender: z.string().nullable().describe('`male` or `female`'),
		birthDate: docTimestamp('Birth date').nullable(),
		birthPlace: z.string().nullable(),
		maritalStatus: z.string().nullable().describe('`single`, `married`, `divorced` or `widowed`'),
	})
	.meta({ id: 'UserAccount' })
	.describe('An account of `auth.users` as the profile routes return it. The avatar is a presigned URL, never the storage key');

/** `data` of `POST /users`: the id of the created account. */
export const userCreatedSchema = z.object({
	id: docUserId('Id of the created account'),
});

/** `data` of the routes that answer 200 without a payload (`noContent()`): always `null`. */
export const emptyDataSchema = z.null().describe('Always `null`: the route returns no data');
