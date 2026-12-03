import { z } from 'zod';
import { docTimestamp } from '@http/openapi-fields';

/**
 * Response bodies of the organization routes (`/organizations/*`) as `/docs`
 * publishes them.
 *
 * @remarks
 * The controllers check these against the service return types with
 * `AssertDoc<DocFits<.>>`. Nothing here validates a response.
 */

/** `data` of the routes that answer 200 with no data. */
export const organizationEmptySchema = z.null().describe('Always `null`: the route returns no data');

/** A row of `auth.organizations`, as the detail and update routes return it. */
export const organizationRecordSchema = z
	.object({
		id: z.string().describe('Organization id'),
		name: z.string().describe('Display name'),
		slug: z.string().describe('Unique kebab-case slug; immutable after creation'),
		logo: z
			.string()
			.nullable()
			.describe('Profile image. Here it is the stored object key (not a URL); the list route presigns it and `GET /organizations/{organizationId}/image-profile` returns a presigned URL'),
		description: z.string().nullable().describe('Free-text description'),
		createdAt: docTimestamp(),
		metadata: z.string().nullable().describe('Free-form metadata stored by Better Auth as a JSON string'),
		deletedAt: docTimestamp('Set when the organization is soft-deleted').nullable(),
	})
	.meta({ id: 'OrganizationRecord' })
	.describe('An organization row');

/** A row of the organization list: the record plus aggregate counts. */
export const organizationListItemSchema = z
	.object({
		id: z.string().describe('Organization id'),
		name: z.string().describe('Display name'),
		slug: z.string().describe('Unique kebab-case slug; immutable after creation'),
		logo: z.string().nullable().describe('Presigned, expiring URL of the profile image; null when none was uploaded'),
		description: z.string().nullable().describe('Free-text description'),
		createdAt: docTimestamp(),
		metadata: z.string().nullable().describe('Free-form metadata stored by Better Auth as a JSON string'),
		deletedAt: docTimestamp('Set when the organization is soft-deleted').nullable(),
		membersCount: z.number().int().describe('Number of members'),
		warehousesCount: z.number().int().describe('Reserved: always 0 until the warehouse count is wired through the warehouse module'),
		projectCount: z.number().int().describe('Reserved placeholder: always 0'),
	})
	.meta({ id: 'OrganizationListItem' })
	.describe('An organization row with member count');

/** One membership of the caller (`GET /organizations/mine`). */
export const organizationMineSchema = z
	.object({
		id: z.string().describe('Organization id'),
		name: z.string().describe('Display name'),
		slug: z.string().describe('Unique slug'),
		logo: z.string().nullable().describe('Presigned, expiring URL of the profile image; null when none was uploaded'),
		role: z.string().describe('Caller\'s roles in this organization, comma-joined (e.g. `member,finance`)'),
	})
	.meta({ id: 'OrganizationMine' })
	.describe('An organization the caller belongs to, with the caller\'s role');

/** `data` of `GET /organizations/mine`: every organization of the caller (not paginated). */
export const organizationMineListSchema = z.array(organizationMineSchema);

/** `data` of `POST /organizations/{organizationId}/image-profile` and its `DELETE`. */
export const organizationImageResultSchema = z.object({
	id: z.string().describe('Organization id'),
	imageKey: z.string().nullable().describe('Object key of the stored WebP image; null after the image was cleared'),
});

/** `data` of `GET /organizations/{organizationId}/image-profile`. */
export const organizationImageUrlSchema = z.object({
	url: z.string().nullable().describe('Presigned, expiring URL of the profile image; null before the first upload'),
});

/** A member with the identity fields of the user. */
export const organizationMemberSchema = z
	.object({
		id: z.string().describe('Member id (not the user id)'),
		organizationId: z.string().describe('Organization id'),
		userId: z.string().describe('Id of the user'),
		role: z.string().describe('Roles, comma-joined (e.g. `member,finance`); `member` is always included'),
		createdAt: docTimestamp('When the user joined'),
		user: z
			.object({
				name: z.string().describe('User name'),
				email: z.string().describe('User email'),
				image: z.string().nullable().describe('Presigned, expiring URL of the avatar; null when none'),
			})
			.nullable()
			.describe('Identity of the user; null when the user row is gone'),
	})
	.meta({ id: 'OrganizationMember' })
	.describe('An organization member');

/** `data` of `POST /organizations/{organizationId}/members`. */
export const organizationMemberAddedSchema = z.object({
	id: z.string().describe('Id of the new member row'),
});

/** `data` of `PATCH /organizations/{organizationId}/members/{memberId}`. */
export const organizationMemberRoleSchema = z.object({
	id: z.string().describe('Member id'),
	role: z.string().describe('The stored roles, comma-joined; `member` is always included'),
});

/** What happened to one user listed in the create body. */
const createUserOutcomeSchema = z.union([
	z.object({ email: z.string(), status: z.literal('added'), memberId: z.string().describe('Member row created for the existing user') }),
	z.object({ email: z.string(), status: z.literal('invited'), invitationId: z.string().describe('Pending invitation created') }),
	z.object({ email: z.string(), status: z.literal('skipped'), reason: z.string().describe('`creator` (the creator is already owner) or `no actor context`') }),
	z.object({ email: z.string(), status: z.literal('failed'), error: z.string().describe('Why this row failed; the organization and the other rows are unaffected') }),
]);

/** `data` of `POST /organizations` (the route is closed: it always answers 409). */
export const organizationCreatedSchema = z.object({
	organization: z.object({
		id: z.string(),
		name: z.string(),
		slug: z.string(),
		logo: z.string().nullable(),
		description: z.string().nullable().describe('Null when unset or whitespace-only'),
	}),
	members: z.array(createUserOutcomeSchema).describe('One outcome per user of the body, in input order'),
});
