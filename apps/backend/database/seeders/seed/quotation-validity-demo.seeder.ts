import { rupiah } from '@ims-erp/common/money';
import { and, asc, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { customers } from '../../../drizzle/schemas/customer.schema';
import { quotationItems, quotationSections, quotations } from '../../../drizzle/schemas/sale.schema';
import { isProductionEnv } from '../../../config/providers/env';
import { computeTotals, lineTotal } from '../../../src/app/sale/utils/quotation-totals';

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
	const customer = await firstActiveCustomer();
	if (!customer) {
		logger.info('Quotation validity demo skipped: no active customer yet');
		return;
	}
	await seedSectionsDemo(customer);
	if (await demoExists(DEMO.code)) {
		logger.info({ inserted: 0 }, 'Quotation validity demo seeded');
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
	const [section] = await drizzleDB
		.insert(quotationSections)
		.values({ quotationId: quotation!.id, title: '', sortOrder: 0, createdAt: now, updatedAt: now })
		.returning({ id: quotationSections.id });
	await drizzleDB.insert(quotationItems).values({
		quotationId: quotation!.id,
		sectionId: section!.id,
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

type TDemoCustomer = { id: string; code: string; name: string; type: string; phone: string | null };

async function firstActiveCustomer(): Promise<TDemoCustomer | null> {
	const [customer] = await drizzleDB
		.select({ id: customers.id, code: customers.code, name: customers.name, type: customers.customerType, phone: customers.phone })
		.from(customers)
		.where(and(eq(customers.status, 'active'), isNull(customers.deletedAt)))
		.orderBy(asc(customers.createdAt))
		.limit(1);
	return customer ?? null;
}

async function demoExists(code: string): Promise<boolean> {
	const [existing] = await drizzleDB
		.select({ id: quotations.id })
		.from(quotations)
		.where(and(eq(quotations.code, code), isNull(quotations.deletedAt)))
		.limit(1);
	return !!existing;
}

/**
 * DB-11-1 (ERP-0329): a draft SPH in the parking format: two titled sections,
 * a line note in the DETAIL column and a 5% net discount. Fixed content (no
 * faker), anchored on its demo code; totals from the service's own rules.
 */
const SECTIONS_DEMO = {
	code: 'DEMO/QT/ERP0329/0001',
	title: 'Demo: Penawaran sistem parkir (ERP-0329)',
	heading: 'PARKING SYSTEM',
	netDiscountRateBps: 500,
	vatBps: 1100,
	sections: [
		{
			title: 'POS MASUK MOBIL & MOTOR',
			items: [
				{ name: 'Barrier gate 3 detik', note: null, unit: 'unit', quantity: '2', unitPrice: rupiah(15_000_000) },
				{ name: 'Loop detector', note: 'optional', unit: 'unit', quantity: '2', unitPrice: rupiah(1_500_000) },
			],
		},
		{
			title: 'SOFTWARE PARKING SYSTEM',
			items: [
				{
					name: 'Lisensi software parkir',
					note: 'setup, termination, configuration',
					unit: 'paket',
					quantity: '1',
					unitPrice: rupiah(12_000_000),
				},
			],
		},
	],
} as const;

async function seedSectionsDemo(customer: TDemoCustomer): Promise<void> {
	if (await demoExists(SECTIONS_DEMO.code)) {
		logger.info({ inserted: 0 }, 'Quotation sections demo seeded');
		return;
	}
	const lines = SECTIONS_DEMO.sections.flatMap((section) =>
		section.items.map((item) => ({ quantity: item.quantity, unitPrice: item.unitPrice, discountAmount: 0 })),
	);
	const totals = computeTotals(lines, { enabled: true, rateBps: SECTIONS_DEMO.vatBps }, SECTIONS_DEMO.netDiscountRateBps);
	await drizzleDB.transaction(async (tx) => {
		const now = new Date();
		const [quotation] = await tx
			.insert(quotations)
			.values({
				code: SECTIONS_DEMO.code,
				baseCode: SECTIONS_DEMO.code,
				title: SECTIONS_DEMO.title,
				heading: SECTIONS_DEMO.heading,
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
				status: 'draft',
				quotationDate: businessDate(0),
				validUntil: businessDate(14),
				vatEnabled: true,
				vatRateBps: SECTIONS_DEMO.vatBps,
				subtotal: totals.subtotal,
				netDiscountRateBps: SECTIONS_DEMO.netDiscountRateBps,
				netDiscountAmount: totals.netDiscountAmount,
				discountTotal: totals.discountTotal,
				taxTotal: totals.taxTotal,
				grandTotal: totals.grandTotal,
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: quotations.id });
		let position = 0;
		for (const [index, demoSection] of SECTIONS_DEMO.sections.entries()) {
			const [section] = await tx
				.insert(quotationSections)
				.values({ quotationId: quotation!.id, title: demoSection.title, sortOrder: index, createdAt: now, updatedAt: now })
				.returning({ id: quotationSections.id });
			await tx.insert(quotationItems).values(
				demoSection.items.map((item) => ({
					quotationId: quotation!.id,
					sectionId: section!.id,
					name: item.name,
					note: item.note,
					unit: item.unit,
					quantity: item.quantity,
					unitPrice: item.unitPrice,
					discountAmount: 0,
					lineTotal: lineTotal({ quantity: item.quantity, unitPrice: item.unitPrice, discountAmount: 0 }),
					sortOrder: position++,
					createdAt: now,
					updatedAt: now,
				})),
			);
		}
	});
	logger.info({ inserted: 1, customer: customer.code }, 'Quotation sections demo seeded');
}
