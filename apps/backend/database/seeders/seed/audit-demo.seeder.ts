import { eq, inArray } from 'drizzle-orm';
import pino from 'pino';
import { appConfig } from '../../../config/providers/config';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleDB } from '../../../drizzle/db';
import { auditLogs } from '../../../drizzle/schemas/audit.schema';
import { organizations, users } from '../../../drizzle/schemas/auth.schema';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** Target of the demo member rows: a placeholder id, never a real member. */
const DEMO_MEMBER_ID = 'seed-demo-member-p71';
const DEMO_MEMBER_EMAIL = 'sales.seed@entragate.local';

/**
 * Demo audit rows for P7-1, one per shape the audit page renders.
 *
 * @remarks
 * The fixed `id` is the anchor: a re-run inserts nothing. `ageMs` staggers
 * `created_at` so "newest first" ordering is visible. The self-approval row
 * shows the OA7 form a marker (`meta.self_approved`), which real approvals
 * only write from P7-3 on.
 */
const DEMO_ROWS: ReadonlyArray<{
	id: string;
	action: string;
	targetType: string;
	targetId: string;
	meta: Record<string, unknown>;
	ageMs: number;
}> = [
	{
		id: 'seed-demo-audit-p71-role-org',
		action: 'member.roleChanged',
		targetType: 'member',
		targetId: DEMO_MEMBER_ID,
		meta: {
			source: 'organization',
			email: DEMO_MEMBER_EMAIL,
			oldRoles: ['member', 'sales'],
			newRoles: ['member', 'sales', 'warehouse'],
		},
		ageMs: 4 * 60 * 60 * 1_000,
	},
	{
		id: 'seed-demo-audit-p71-role-user-admin',
		action: 'member.roleChanged',
		targetType: 'user',
		targetId: DEMO_MEMBER_ID,
		meta: {
			source: 'user_admin',
			email: DEMO_MEMBER_EMAIL,
			oldRoles: ['member', 'sales'],
			newRoles: ['member', 'sales', 'warehouse'],
		},
		ageMs: 4 * 60 * 60 * 1_000 - 1_000,
	},
	{
		id: 'seed-demo-audit-p71-member-removed',
		action: 'member.removed',
		targetType: 'member',
		targetId: DEMO_MEMBER_ID,
		meta: {
			source: 'organization',
			email: DEMO_MEMBER_EMAIL,
			roles: ['member', 'sales', 'warehouse'],
		},
		ageMs: 2 * 60 * 60 * 1_000,
	},
	{
		id: 'seed-demo-audit-p71-self-approved',
		action: 'quotation.approved',
		targetType: 'quotation',
		targetId: 'seed-demo-quotation-p71',
		meta: { code: 'DEMO/SPH/P71/0001', self_approved: true },
		ageMs: 60 * 60 * 1_000,
	},
];

/**
 * Seeds demo audit entries for the audit page (P7-1, A-10).
 *
 * @remarks
 * Dev only (demo content). The actor is the seed admin and the tenant is the
 * seed organization; skipped when either is missing so a partial seed never
 * aborts the remaining seeders. Idempotent on the fixed row ids.
 */
export async function seedAuditDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Audit demo skipped in production');
		return;
	}

	const [admin] = await drizzleDB
		.select({ id: users.id, email: users.email })
		.from(users)
		.where(eq(users.email, appConfig.auth.seedAdminEmail))
		.limit(1);
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	if (!admin || !organization) {
		logger.info('Audit demo skipped: seed admin or seed organization missing');
		return;
	}

	const existing = await drizzleDB
		.select({ id: auditLogs.id })
		.from(auditLogs)
		.where(inArray(auditLogs.id, DEMO_ROWS.map((row) => row.id)));
	const have = new Set(existing.map((row) => row.id));
	const missing = DEMO_ROWS.filter((row) => !have.has(row.id));
	if (missing.length === 0) {
		logger.info({ inserted: 0 }, 'Audit demo already seeded');
		return;
	}

	const now = Date.now();
	await drizzleDB.insert(auditLogs).values(
		missing.map((row) => ({
			id: row.id,
			actorUserId: admin.id,
			actorEmail: admin.email,
			action: row.action,
			targetType: row.targetType,
			targetId: row.targetId,
			organizationId: organization.id,
			meta: row.meta,
			ipAddress: null,
			userAgent: 'seed',
			createdAt: new Date(now - row.ageMs),
		})),
	);
	logger.info({ inserted: missing.length }, 'Audit demo seeded');
}
