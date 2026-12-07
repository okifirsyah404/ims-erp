import { z } from 'zod';
import { AUDIT_ACTIONS } from '@drizzle/schemas/audit.schema';

/**
 * Request/response contracts for the audit read API.
 *
 * @remarks
 * Only the read side has a contract: writes are performed internally by the
 * services that own each business action, never over HTTP.
 */

/** Audit listing query. All filters are optional and ANDed. */
export const auditQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1 (ignored by the export)'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100 (ignored by the export)'),
	action: z.enum(AUDIT_ACTIONS).optional().describe('Only entries of this action (`<domain>.<event>`)'),
	actorUserId: z.string().min(1).optional().describe('Only entries done by this user id'),
	targetType: z
		.enum([
			'invitation',
			'user',
			'role',
			'member',
			'organization',
			// P7-1: approval and export targets, filterable on the audit page.
			'quotation',
			'sales_order',
			'purchase_order',
			'payment',
			'expense_claim',
			'cash_advance',
			'payroll_run',
			'export',
			// M09-7: settlement of an advance.
			'expense_settlement',
		])
		.optional()
		.describe('Only entries about this kind of record'),
	organizationId: z.string().min(1).optional().describe('Only entries of this organization; without it entries of every organization (and system entries) are listed'),
	/** Inclusive ISO-8601 lower bound. */
	from: z.string().datetime().optional().describe('Inclusive lower bound, ISO 8601 (compared to the second)'),
	/** Exclusive ISO-8601 upper bound. */
	to: z.string().datetime().optional().describe('Exclusive upper bound, ISO 8601 (compared to the second)'),
});
export type TAuditQuery = z.infer<typeof auditQuerySchema>;

/** Admin-facing audit row. */
export type TAdminAudit = {
	id: string;
	/** Null for system-originated entries (ADR-0014: no actor is guaranteed). */
	actorUserId: string | null;
	actorEmail: string | null;
	/** Current display name of the actor (U-3); null for system entries or a user that is gone. */
	actorName: string | null;
	action: string;
	targetType: string;
	targetId: string;
	organizationId: string | null;
	meta: Record<string, unknown> | null;
	ipAddress: string | null;
	userAgent: string | null;
	/** Personal API key that made the change (ADR-0034); null for a session. */
	apiKeyId: string | null;
	createdAt: Date;
};
