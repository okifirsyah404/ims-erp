import { and, asc, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { customers } from '../../../drizzle/schemas/customer.schema';
import { projects } from '../../../drizzle/schemas/project.schema';
import { isProductionEnv } from '../../../config/providers/env';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** Anchor of the demo row: a code outside the numbering series. */
const DEMO_CODE = 'DEMO/PRJ/B40/0001';
/** Rp 12.500.000 contract value (integer IDR minor units, ADR-0002). */
const CONTRACT_VALUE = 1_250_000_000;

/**
 * One active project linked to the first active customer (B-40), so the
 * customer page's history shows a row under Projects next to the quotation,
 * sales order, invoice and ticket demo rows.
 *
 * @remarks
 * - Dev only; idempotent on {@link DEMO_CODE}.
 * - The balance card is not seeded: an issued invoice posts a journal, so it is
 *   produced by issuing an invoice in the app, never by a seeder insert.
 * - Needs an active customer (none is seeded: every customer owns a Better
 *   Auth account, ERP-0114); skipped until one exists, inserted on the next run.
 */
export async function seedCustomerHistoryDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Customer history demo skipped in production');
		return;
	}
	const [existing] = await drizzleDB.select({ id: projects.id }).from(projects).where(eq(projects.code, DEMO_CODE)).limit(1);
	if (existing) {
		logger.info({ inserted: 0 }, 'Customer history demo already seeded');
		return;
	}
	const [customer] = await drizzleDB
		.select({ id: customers.id, name: customers.name })
		.from(customers)
		.where(and(eq(customers.status, 'active'), isNull(customers.deletedAt)))
		.orderBy(asc(customers.createdAt))
		.limit(1);
	if (!customer) {
		logger.info('Customer history demo skipped: no active customer yet (create one in CRM, then seed again)');
		return;
	}
	const now = new Date();
	await drizzleDB.insert(projects).values({
		code: DEMO_CODE,
		orderCode: 'DEMO-SO-B40',
		customerId: customer.id,
		customerName: customer.name,
		title: 'Instalasi akses pintu kantor (demo riwayat pelanggan)',
		siteName: 'Kantor pelanggan',
		contractValue: CONTRACT_VALUE,
		stage: 'preparation',
		status: 'active',
		createdAt: now,
		updatedAt: now,
	});
	logger.info({ inserted: 1, code: DEMO_CODE }, 'Customer history demo seeded');
}
