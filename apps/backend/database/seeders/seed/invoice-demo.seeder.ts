import { and, asc, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { organizations } from '../../../drizzle/schemas/auth.schema';
import { customers } from '../../../drizzle/schemas/customer.schema';
import { invoiceItems, invoices } from '../../../drizzle/schemas/sale.schema';
import { isProductionEnv } from '../../../config/providers/env';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * The demo drafts; each title is its anchor, so the seeder writes it once.
 * Codes are demo-only, outside the numbering series, so real numbers stay
 * gap-free. Amounts are integer IDR minor units (ADR-0002).
 */
const DEMOS = [
	/** B-42 (KF-S6): Rp 500.000 service, 11% VAT. */
	{ title: 'Demo: Jasa servis tanpa SO (B-42)', code: 'DEMO/INV/B42/0001', line: 'Jasa servis', base: 50_000_000, vatBps: 1100 },
	/**
	 * B-33 (KF-K3): Rp 10.000.000 installation service without VAT, so the
	 * customer can withhold PPh 23 Rp 200.000 and pay Rp 9.800.000.
	 */
	{ title: 'Demo: Jasa instalasi dipotong PPh 23 (B-33)', code: 'DEMO/INV/B33/0001', line: 'Jasa instalasi access control', base: 1_000_000_000, vatBps: 0 },
] as const;

/** Jakarta business date `days` from today. */
function businessDate(days: number): string {
	return new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Draft invoices without a sales order for the demo screens: a service line
 * billed straight to the first active customer (B-42, KF-S6), and a service
 * invoice whose customer withholds PPh 23 on the receipt (B-33, KF-K3).
 *
 * @remarks
 * - Dev only; idempotent on each demo title.
 * - No customer is seeded anywhere (every customer owns a Better Auth account,
 *   ERP-0114), so the row is skipped until one exists in CRM; a second run
 *   after that inserts it, a third inserts nothing.
 * - A draft posts nothing: issuing it from the invoice page, then recording
 *   the payment (for B-33: Rp 9.800.000 + PPh 23 Rp 200.000) is the demo.
 */
export async function seedInvoiceDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Invoice demo skipped in production');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	if (!organization) return;

	const [customer] = await drizzleDB
		.select({ id: customers.id, code: customers.code, name: customers.name, type: customers.customerType, phone: customers.phone })
		.from(customers)
		.where(and(eq(customers.status, 'active'), isNull(customers.deletedAt)))
		.orderBy(asc(customers.createdAt))
		.limit(1);
	if (!customer) {
		logger.info('Invoice demo skipped: no active customer yet (create one in CRM, then seed again)');
		return;
	}

	let inserted = 0;
	for (const demo of DEMOS) {
		const [existing] = await drizzleDB
			.select({ id: invoices.id })
			.from(invoices)
			.where(and(eq(invoices.title, demo.title), isNull(invoices.deletedAt)))
			.limit(1);
		if (existing) continue;
		const vat = Math.round((demo.base * demo.vatBps) / 10_000);
		const now = new Date();
		const [invoice] = await drizzleDB
			.insert(invoices)
			.values({
				organizationId: organization.id,
				code: demo.code,
				invoiceType: 'sales',
				customerId: customer.id,
				customerSnapshot: {
					code: customer.code,
					name: customer.name,
					type: customer.type,
					email: null,
					phone: customer.phone,
					taxId: null,
					addressLine: null,
					postalCode: null,
				} as never,
				title: demo.title,
				dueDate: businessDate(30),
				vatEnabled: demo.vatBps > 0,
				vatRateBps: demo.vatBps,
				subtotal: demo.base,
				discountTotal: 0,
				taxTotal: vat,
				grandTotal: demo.base + vat,
				paidTotal: 0,
				outstandingTotal: 0,
				currencyCode: 'IDR',
				status: 'draft',
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: invoices.id });
		await drizzleDB.insert(invoiceItems).values({
			organizationId: organization.id,
			invoiceId: invoice!.id,
			description: demo.line,
			quantity: '1',
			unitPrice: demo.base,
			discountAmount: 0,
			taxAmount: vat,
			lineTotal: demo.base + vat,
			currencyCode: 'IDR',
			createdAt: now,
			updatedAt: now,
		});
		inserted += 1;
	}
	logger.info({ inserted, customer: customer.code }, 'Invoice demo seeded');
}
