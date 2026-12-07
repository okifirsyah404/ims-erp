import { z } from 'zod';
import { AUDIT_ACTIONS } from '@drizzle/schemas/audit.schema';
import { docEnum, docTimestamp } from '@http/openapi-fields';

/** One entry of the append-only audit ledger. */
export const auditEntrySchema = z
	.object({
		id: z.string().describe('Entry id (uuid text)'),
		actorUserId: z.string().nullable().describe('User who did the action; null for system-originated entries'),
		actorEmail: z.string().nullable().describe('Email of the actor when the entry was written (a copy, so it survives a deleted user)'),
		actorName: z.string().nullable().describe('Current display name of the actor; null for system entries or when the user is gone'),
		action: docEnum(AUDIT_ACTIONS, 'What happened, `<domain>.<event>` (e.g. `payment.approved`, `export.performed`)'),
		targetType: z.string().describe('Kind of record acted on (e.g. `user`, `payment`, `export`)'),
		targetId: z.string().describe('Id of the record acted on'),
		organizationId: z.string().nullable().describe('Organization the action happened in; null for global (application-admin) and system actions'),
		meta: z
			.record(z.string(), z.unknown())
			.nullable()
			.describe('Open, action-specific payload (before/after snapshots, emails, role names, `self_approved`); its keys differ per action'),
		ipAddress: z.string().nullable().describe("Caller's address as the request carried it (`x-forwarded-for` header, possibly a list); null when not recorded"),
		userAgent: z.string().nullable().describe("Caller's `User-Agent` header; null when not recorded"),
		apiKeyId: z.string().nullable().describe('Personal API key that made the change (ADR-0034); null for a signed-in session or a system write'),
		createdAt: docTimestamp('When the entry was written'),
	})
	.meta({ id: 'AuditEntry' });
