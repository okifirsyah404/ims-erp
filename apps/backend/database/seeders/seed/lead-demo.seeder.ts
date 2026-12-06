import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { customers } from '../../../drizzle/schemas/customer.schema';
import { productModels } from '../../../drizzle/schemas/product.schema';
import { leadItems, leads } from '../../../drizzle/schemas/project.schema';
import { isProductionEnv } from '../../../config/providers/env';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Demo customer-first leads for the CRM Leads page (WA-2).
 *
 * @remarks
 * Each row exercises one rule of the lead dialog so the form UAT has data to
 * open, not only an empty "new lead" dialog:
 *
 * - a WhatsApp lead whose follow-up has already passed: editing it must still
 *   save other fields (the "not in the past" rule only applies to a new or
 *   changed follow-up);
 * - a website lead with an estimated value, a follow-up in three days and one
 *   product line;
 * - a referral lead without a follow-up.
 *
 * Customers are inserted directly (no Better Auth account) because this
 * seeder only needs the lead labels; names and contacts are fixed fictitious
 * values. Idempotent: rows are found by code/name and never updated, so a
 * second run inserts nothing.
 */
export async function seedDemoLeads(now: number = Date.now()): Promise<number> {
	if (isProductionEnv()) {
		logger.info('Demo lead seeding skipped in production');
		return 0;
	}

	const people = [
		{ code: 'DEMO-LEAD-001', name: 'Budi Santoso (contoh)', phone: '+6281234500001' },
		{ code: 'DEMO-LEAD-002', name: 'Siti Rahma (contoh)', phone: '+6281234500002' },
		{ code: 'DEMO-LEAD-003', name: 'Andi Wijaya (contoh)', phone: '+6281234500003' },
	];
	const ids = new Map<string, string>();
	for (const person of people) {
		const [existing] = await drizzleDB
			.select({ id: customers.id })
			.from(customers)
			.where(and(eq(customers.code, person.code), isNull(customers.deletedAt)))
			.limit(1);
		if (existing) {
			ids.set(person.code, existing.id);
			continue;
		}
		const [inserted] = await drizzleDB
			.insert(customers)
			.values({
				code: person.code,
				name: person.name,
				phone: person.phone,
				customerType: 'individual',
				status: 'active',
				createdAt: new Date(now),
				updatedAt: new Date(now),
			})
			.returning({ id: customers.id });
		ids.set(person.code, inserted.id);
	}

	const rows = [
		{
			customerId: ids.get('DEMO-LEAD-001')!,
			source: 'whatsapp',
			status: 'new',
			needs: 'Akses pintu kantor 2 lantai, 4 pintu.',
			nextFollowUpAt: new Date(now - DAY_MS),
			marker: 'Akses pintu kantor 2 lantai, 4 pintu.',
		},
		{
			customerId: ids.get('DEMO-LEAD-002')!,
			source: 'website',
			status: 'contacted',
			needs: 'Mesin absensi wajah untuk 3 cabang.',
			// Rp 15.000.000 in minor units.
			estimatedValue: 1_500_000_000,
			nextFollowUpAt: new Date(now + 3 * DAY_MS),
			marker: 'Mesin absensi wajah untuk 3 cabang.',
		},
		{
			customerId: ids.get('DEMO-LEAD-003')!,
			source: 'referral',
			status: 'new',
			needs: null,
			nextFollowUpAt: null,
			marker: null,
		},
	] as const;

	// ERP-0292: the first live product model (ADR-0036 catalog of kind product).
	const product = await drizzleDB
		.select({ id: productModels.id })
		.from(productModels)
		.where(isNull(productModels.deletedAt))
		.limit(1)
		.then(([row]) => (row ? { ...row, kind: 'product' as const } : undefined));

	let inserted = 0;
	for (const row of rows) {
		const [existing] = await drizzleDB
			.select({ id: leads.id })
			.from(leads)
			.where(and(eq(leads.customerId, row.customerId), eq(leads.source, row.source)))
			.limit(1);
		if (existing) continue;
		const [lead] = await drizzleDB
			.insert(leads)
			.values({
				customerId: row.customerId,
				source: row.source,
				status: row.status,
				needs: row.needs,
				estimatedValue: 'estimatedValue' in row ? row.estimatedValue : null,
				nextFollowUpAt: row.nextFollowUpAt,
				createdAt: new Date(now),
				updatedAt: new Date(now),
			})
			.returning({ id: leads.id });
		if (product && row.marker === rows[1].marker) {
			await drizzleDB.insert(leadItems).values({
				leadId: lead.id,
				productId: product.id,
				productKind: product.kind,
				// ERP-0291: the catalog item pair names the same id (ADR-0036).
				itemType: product.kind,
				itemId: product.id,
				quantity: '2',
				sortOrder: 0,
				createdAt: new Date(now),
				updatedAt: new Date(now),
			});
		}
		inserted += 1;
	}
	logger.info({ inserted }, 'Demo leads seeded');
	return inserted;
}
