import { z } from 'zod';
import {
	employmentTypeSchema,
	erpRoleNames,
	organizationRoleSchema,
} from '@ims-erp/common';

/**
 * Request contracts for the organization-scoped invitation routes.
 *
 * @remarks
 * The organization module owns these shapes instead of importing the user
 * module's `invitation.contract.ts`: the org surface has no `organizationId`
 * in the body (it comes from the path, so a caller can never invite into an
 * organization it was not authorized for) and no app-level variant at all.
 * Both modules validate the same rules; only the boundary differs.
 */

/** Body row for an organization invitation. `name` is required. */
export const orgInvitationRowSchema = z.object({
	email: z.email().max(320).describe('Address the invitation link is sent to'),
	/** Prefills the pre-created user and the claim profile form. */
	name: z.string().min(1).max(120).describe('Invitee name; prefills the account and the claim form'),
	/**
	 * Closed ERP role enum list; the service defaults to `['member']`.
	 * Stored comma-joined (ERP-0041 multi-role).
	 */
	organizationRoles: z
		.array(organizationRoleSchema)
		.min(1)
		.max(erpRoleNames.length)
		.optional()
		.describe('Roles granted on claim; `member` is always added. `owner` is never invitable; `hr` only by an owner or application admin'),
	/**
	 * Employee profile created alongside the invitation (ERP-0034). The org
	 * surface has no `organizationId` (it comes from the path) but the same
	 * permanent/temporary choice applies. Absent = `permanent`.
	 */
	employmentType: employmentTypeSchema.optional().describe('Kind of employee record created with the invitation; default `permanent`'),
});
/** Parsed {@link orgInvitationRowSchema}. */
export type TOrgInvitationRow = z.infer<typeof orgInvitationRowSchema>;

/** Single invite or a bulk batch (cap 100, matching the shared pipeline). */
export const createOrgInvitationSchema = z.union([
	orgInvitationRowSchema,
	z.array(orgInvitationRowSchema).min(1).max(100),
]);

/** Path params for the collection routes. */
export const orgInvitationListParamsSchema = z.object({
	organizationId: z.string().min(1).describe('Organization id; must be the caller\'s selected organization unless the caller is an application admin'),
});

/** Path params for the id-targeted routes. */
export const orgInvitationParamsSchema = z.object({
	organizationId: z.string().min(1).describe('Organization id; must be the caller\'s selected organization unless the caller is an application admin'),
	invitationId: z.string().min(1).describe('Invitation id'),
});

/** Query for the organization's pending-invitation table. */
export const orgInvitationQuerySchema = z.object({
	status: z.enum(['pending', 'accepted', 'cancelled', 'expired']).optional().describe('Only invitations in this status'),
	email: z.string().min(1).optional().describe('Partial email match'),
	page: z.coerce.number().int().min(1).optional().describe('Page number, from 1 (default 1)'),
	limit: z.coerce.number().int().min(1).max(100).optional().describe('Rows per page, at most 100 (default 50)'),
});

/** Query of the bulk-invite template download (the handler reads `format` from the URL). */
export const orgInvitationTemplateQuerySchema = z.object({
	format: z.enum(['xlsx', 'csv']).optional().describe('File format; anything other than `csv` gives `xlsx`'),
});
