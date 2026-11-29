import { and, asc, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { customers } from '../../../drizzle/schemas/customer.schema';
import { quotationItems, quotations } from '../../../drizzle/schemas/sale.schema';
import { isProductionEnv } from '../../../config/providers/env';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * A sent quotation whose valid-until date has passed (PH-SPH, FU3): it shows
 * the Expired badge in the list and counts in the dashboard's expired
 * quotations card. The code is demo-only, outside the numbering series, and
 * is the seeder's anchor. Amounts are integer IDR minor units (ADR-0002).
 */
const DEMO = {
	code: 'DEMO/QT/PHSPH/0001',
	title: 'Demo: Penawaran kedaluwarsa (PH-SPH)',
	line: 'Jasa instalasi access door',
	base: 1_000_000_000,
	vatBps: 1100,
} as const;

/** Jakarta business date `days` from today. */
function businessDate(days: number): string {
	return new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Dev only; idempotent on the demo code. Skipped until a customer exists
 * (no customer is seeded, ERP-0114). Dated 20 days ago, valid for 14 days,
 * so it expired 6 days before the seed day.
 */
export async function seedQuotationValidityDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Quotation validity demo skipped in production');
		return;
	}
	const [existing] = await drizzleDB
		.select({ id: quotations.id })
		.from(quotations)
		.where(and(eq(quotations.code, DEMO.code), isNull(quotations.deletedAt)))
		.limit(1);
	if (existing) {
		logger.info({ inserted: 0 }, 'Quotation validity demo seeded');
		return;
	}
	const [customer] = await drizzleDB
		.select({ id: customers.id, code: customers.code, name: customers.name, type: customers.customerType, phone: customers.phone })
		.from(customers)
		.where(and(eq(customers.status, 'active'), isNull(customers.deletedAt)))
		.orderBy(asc(customers.createdAt))
		.limit(1);
	if (!customer) {
		logger.info('Quotation validity demo skipped: no active customer yet');
		return;
	}
	const vat = Math.round((DEMO.base * DEMO.vatBps) / 10_000);
	const now = new Date();
	const [quotation] = await drizzleDB
		.insert(quotations)
		.values({
			code: DEMO.code,
			baseCode: DEMO.code,
			title: DEMO.title,
			customerId: customer.id,
			customerSnapshot: {
				code: customer.code,
				name: customer.name,
				type: customer.type,
				email: null,
				phone: customer.phone,
				whatsapp: customer.phone,
				taxId: null,
				addressLine: null,
				postalCode: null,
			} as never,
			status: 'sent',
			quotationDate: businessDate(-20),
			validUntil: businessDate(-6),
			vatEnabled: true,
			vatRateBps: DEMO.vatBps,
			subtotal: DEMO.base,
			discountTotal: 0,
			taxTotal: vat,
			grandTotal: DEMO.base + vat,
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: quotations.id });
	await drizzleDB.insert(quotationItems).values({
		quotationId: quotation!.id,
		name: DEMO.line,
		unit: 'paket',
		quantity: '1',
		unitPrice: DEMO.base,
		discountAmount: 0,
		lineTotal: DEMO.base,
		createdAt: now,
		updatedAt: now,
	});
	logger.info({ inserted: 1, customer: customer.code }, 'Quotation validity demo seeded');
}
