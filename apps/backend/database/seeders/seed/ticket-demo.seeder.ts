import { and, asc, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { customers } from '../../../drizzle/schemas/customer.schema';
import { tickets } from '../../../drizzle/schemas/ticket.schema';
import { isProductionEnv } from '../../../config/providers/env';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** Anchor of the demo row: a code outside the numbering series. */
const DEMO_CODE = 'DEMO/TKT/B31/0001';
/** Rp 350.000 service cost (integer IDR minor units, ADR-0002). */
const SERVICE_COST = 35_000_000;

/**
 * One resolved, paid service ticket out of warranty (B-31, KF-P1), so the
 * ticket page shows the Billing card with Create invoice / Create quotation.
 *
 * @remarks
 * - Dev only; idempotent on {@link DEMO_CODE}.
 * - Needs an active customer (none is seeded: every customer owns a Better
 *   Auth account, ERP-0114); skipped until one exists, inserted on the next run.
 */
export async function seedTicketDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Ticket demo skipped in production');
		return;
	}
	const [existing] = await drizzleDB.select({ id: tickets.id }).from(tickets).where(eq(tickets.code, DEMO_CODE)).limit(1);
	if (existing) {
		logger.info({ inserted: 0 }, 'Ticket demo already seeded');
		return;
	}
	const [customer] = await drizzleDB
		.select({ id: customers.id, name: customers.name })
		.from(customers)
		.where(and(eq(customers.status, 'active'), isNull(customers.deletedAt)))
		.orderBy(asc(customers.createdAt))
		.limit(1);
	if (!customer) {
		logger.info('Ticket demo skipped: no active customer yet (create one in CRM, then seed again)');
		return;
	}
	const now = new Date();
	await drizzleDB.insert(tickets).values({
		code: DEMO_CODE,
		customerId: customer.id,
		customerName: customer.name,
		serialNumber: 'DEMO-SN-B31',
		deviceDescription: 'Door access controller',
		channel: 'phone',
		reporterName: customer.name,
		complaint: 'Controller mati setelah korsleting listrik (di luar garansi).',
		reportedAt: now,
		inWarranty: false,
		status: 'resolved',
		resolution: 'Ganti board power controller.',
		serviceCost: SERVICE_COST,
		resolvedAt: now,
		createdAt: now,
		updatedAt: now,
	} as never);
	logger.info({ inserted: 1, code: DEMO_CODE }, 'Ticket demo seeded');
}
