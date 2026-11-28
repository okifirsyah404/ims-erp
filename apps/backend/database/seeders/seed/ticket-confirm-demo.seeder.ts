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
const DEMO_CODE = 'DEMO/TKT/B36/0001';

/**
 * One resolved service ticket waiting for the customer's confirmation (B-36), owned
 * by the first customer with an active portal login, so the portal ticket page shows
 * "Confirm fixed" and closing it can be tried end to end.
 *
 * @remarks
 * - Dev only; idempotent on {@link DEMO_CODE}. Confirming it closes the row; it is not
 *   re-opened by a later run.
 * - In warranty with no cost, so it never shows up as billable (B-31).
 * - Needs a customer with an active portal login (none is seeded: logins are created
 *   by staff or by sign-up); skipped until one exists, inserted on the next run.
 */
export async function seedTicketConfirmDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Ticket confirm demo skipped in production');
		return;
	}
	const [existing] = await drizzleDB.select({ id: tickets.id }).from(tickets).where(eq(tickets.code, DEMO_CODE)).limit(1);
	if (existing) {
		logger.info({ inserted: 0 }, 'Ticket confirm demo already seeded');
		return;
	}
	const [customer] = await drizzleDB
		.select({ id: customers.id, name: customers.name })
		.from(customers)
		.where(and(eq(customers.status, 'active'), eq(customers.portalStatus, 'active'), isNull(customers.deletedAt)))
		.orderBy(asc(customers.createdAt))
		.limit(1);
	if (!customer) {
		logger.info('Ticket confirm demo skipped: no customer with an active portal login yet');
		return;
	}
	const now = new Date();
	await drizzleDB.insert(tickets).values({
		code: DEMO_CODE,
		customerId: customer.id,
		customerName: customer.name,
		serialNumber: 'DEMO-SN-B36',
		deviceDescription: 'Card reader pintu lobi',
		channel: 'portal',
		reporterName: customer.name,
		complaint: 'Card reader pintu lobi tidak membaca kartu sejak pagi.',
		reportedAt: now,
		inWarranty: true,
		status: 'resolved',
		resolution: 'Kabel data card reader dikencangkan ulang dan diuji dengan tiga kartu.',
		serviceCost: 0,
		resolvedAt: now,
		createdAt: now,
		updatedAt: now,
	} as never);
	logger.info({ inserted: 1, code: DEMO_CODE }, 'Ticket confirm demo seeded');
}
