import { and, isNull, sql } from 'drizzle-orm';
import pino from 'pino';
import { appConfig } from '../../config/providers/config';
import { drizzleDB } from '../../drizzle/db';
import { users } from '../../drizzle/schemas/auth.schema';
import { GLOBAL_ADMIN_ROLE } from '../../src/providers/better-auth/ac/admin-ac';
import { seedAuth } from '../seeders/seed/auth.seeder';
import { defaultAdminCredentials, InitialAdminCredentialsError } from './admin-credentials';
import { seedChartOfAccounts } from '../seeders/seed/chart-of-accounts.seeder';
import { seedFinance } from '../seeders/seed/finance.seeder';
import { seedLeaveTypes } from '../seeders/seed/hr-leave-types.seeder';
import { seedLocations } from '../seeders/seed/location.seeder';
import { seedNotificationTemplates } from '../seeders/seed/notification-templates.seeder';
import { seedOrganizationRoles } from '../seeders/seed/organization-roles.seeder';
import { seedOrganization } from '../seeders/seed/organization.seeder';
import { seedPurchaseTermTemplates } from '../seeders/seed/procurement-term-templates.seeder';
import { seedPph21Statutory, seedTaxTypes } from '../seeders/seed/tax.seeder';

const logger = pino({ timestamp: false, formatters: { level: (label) => ({ level: label }) } });

async function anyAdminExists(): Promise<boolean> {
	const [row] = await drizzleDB
		.select({ id: users.id })
		.from(users)
		// Better Auth stores roles comma-joined; match the admin role exactly.
		.where(
			and(
				isNull(users.deletedAt),
				sql`${GLOBAL_ADMIN_ROLE} = ANY(string_to_array(${users.role}, ','))`,
			),
		)
		.limit(1);
	return row != null;
}

/**
 * The first admin: created from `INITIAL_ADMIN_*` only when no admin exists.
 * Refuses the default credentials, so a deployed database never gets a
 * well-known password.
 */
async function seedInitialAdmin(): Promise<number> {
	if (await anyAdminExists()) {
		logger.info('An admin account exists; skipping the initial admin');
		return 0;
	}
	const missing = defaultAdminCredentials({
		email: appConfig.auth.seedAdminEmail,
		password: appConfig.auth.seedAdminPassword,
	});
	if (missing.length > 0) throw new InitialAdminCredentialsError(missing);
	return seedAuth();
}

/** One reference dataset of the startup seed. */
type InitialDataset = { name: string; seed: () => Promise<number | void> };

/**
 * Reference data every database needs, in dependency order (the organization
 * needs the admin as owner; chart of accounts, finance and tax are
 * organization-scoped; finance links to the chart of accounts).
 *
 * Not seeded here, by decision: the company profile (the owner fills it in),
 * products, warehouses, inventory and every demo dataset (local
 * `bun run drizzle:seed` only).
 */
const INITIAL_DATASETS: InitialDataset[] = [
	{ name: 'admin', seed: seedInitialAdmin },
	{ name: 'locations', seed: () => seedLocations(drizzleDB) },
	{ name: 'organization', seed: seedOrganization },
	{ name: 'organization roles', seed: seedOrganizationRoles },
	{ name: 'notification templates', seed: seedNotificationTemplates },
	{ name: 'chart of accounts', seed: seedChartOfAccounts },
	{ name: 'cash/bank accounts', seed: seedFinance },
	{ name: 'tax types', seed: seedTaxTypes },
	{ name: 'PPh 21 tables', seed: seedPph21Statutory },
	{ name: 'leave types', seed: seedLeaveTypes },
	{ name: 'purchase term templates', seed: seedPurchaseTermTemplates },
];

/** A dataset of the startup seed failed; names it for the log. */
export class InitialSeedError extends Error {
	constructor(
		readonly dataset: string,
		cause: unknown,
	) {
		super(`Initial seed failed at "${dataset}": ${cause instanceof Error ? cause.message : String(cause)}`, {
			cause,
		});
		this.name = 'InitialSeedError';
	}
}

/**
 * Insert the reference rows that are missing. Existing rows are never
 * changed, so owner edits survive every restart.
 *
 * @returns rows inserted in total (0 on a normal restart)
 */
export async function runInitialSeed(): Promise<number> {
	let inserted = 0;
	for (const dataset of INITIAL_DATASETS) {
		try {
			inserted += (await dataset.seed()) ?? 0;
		} catch (error) {
			if (error instanceof InitialAdminCredentialsError) throw error;
			throw new InitialSeedError(dataset.name, error);
		}
	}
	return inserted;
}
