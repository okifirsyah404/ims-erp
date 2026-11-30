import { and, eq } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { organizations } from '../../../drizzle/schemas/auth.schema';
import { accountingPeriods } from '../../../drizzle/schemas/finance.schema';
import { isProductionEnv } from '../../../config/providers/env';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * The demo months; (organization, year, month) is the anchor, matching the
 * `accounting_periods_period_uq` unique index.
 *
 * December 2026 is deliberately absent: the M09-4 walk-through prepares it
 * from the closing page as Finance.
 */
const DEMOS = [
	/** M09-4 (RO4): a locked month the owner can reopen with a reason. */
	{ year: 2026, month: 10, status: 'locked' },
	/** M09-4: the running month, still open for posting. */
	{ year: 2026, month: 11, status: 'open' },
] as const;

/**
 * Accounting periods for the period-closing screen (M09-4).
 *
 * @remarks
 * - Dev only; idempotent on (organization, year, month): an existing month
 *   is left as it is (it may already hold postings), so a second run
 *   inserts nothing.
 * - The locked month carries `closed_at` but no balance snapshot; it has no
 *   postings, so the snapshot would be empty anyway.
 */
export async function seedAccountingPeriodDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Accounting period demo skipped in production');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	if (!organization) return;

	let inserted = 0;
	for (const demo of DEMOS) {
		const [existing] = await drizzleDB
			.select({ id: accountingPeriods.id })
			.from(accountingPeriods)
			.where(
				and(
					eq(accountingPeriods.organizationId, organization.id),
					eq(accountingPeriods.periodYear, demo.year),
					eq(accountingPeriods.periodMonth, demo.month),
				),
			)
			.limit(1);
		if (existing) continue;
		const mm = String(demo.month).padStart(2, '0');
		const now = new Date();
		await drizzleDB.insert(accountingPeriods).values({
			organizationId: organization.id,
			code: `${demo.year}-${mm}`,
			periodYear: demo.year,
			periodMonth: demo.month,
			startDate: `${demo.year}-${mm}-01`,
			endDate: new Date(Date.UTC(demo.year, demo.month, 0)).toISOString().slice(0, 10),
			status: demo.status,
			closedAt: demo.status === 'locked' ? now : null,
			createdAt: now,
			updatedAt: now,
		});
		inserted += 1;
	}
	logger.info({ inserted }, 'Accounting period demo seeded');
}
