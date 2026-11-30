import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { organizations } from '../../../drizzle/schemas/auth.schema';
import { chartOfAccounts, supplierBills } from '../../../drizzle/schemas/finance.schema';
import { supplierCompanies } from '../../../drizzle/schemas/supplier.schema';
import { isProductionEnv } from '../../../config/providers/env';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** Header of the demo block; its parent is the core `6-0000 Beban Operasional`. */
const DEMO_HEADER = { code: '6-9000', name: 'Beban Rinci (Demo)', parentCode: '6-0000' } as const;

/** Twenty cost kinds x four units = 80 postable expense accounts `6-9001`..`6-9080`. */
const COST_KINDS = [
	'BBM',
	'Tol dan Parkir',
	'Konsumsi',
	'Akomodasi',
	'Tiket Perjalanan',
	'Sewa Kendaraan',
	'Sewa Peralatan',
	'Perawatan Kendaraan',
	'Perawatan Peralatan',
	'Alat Tulis',
	'Pulsa dan Data',
	'Ekspedisi',
	'Material Habis Pakai',
	'Kabel dan Aksesoris',
	'Pelatihan',
	'Lisensi Perangkat Lunak',
	'Langganan Cloud',
	'Asuransi',
	'Keamanan',
	'Kebersihan',
] as const;
const UNITS = ['Instalasi', 'Maintenance', 'Proyek', 'Kantor'] as const;

/**
 * Demo draft bills of the demo supplier: the M09-2 bill debits a demo expense
 * account beyond the first 100 accounts; the two M09-3 bills (posting-rule
 * expense account) are recorded and then paid together with PPh 23 withheld
 * in the supplier payment UAT.
 */
const DEMO_BILLS = [
	{ code: 'DEMO/BILL/M092/0001', expenseAccountCode: '6-9077', subtotal: 1_500_000_00, taxTotal: 165_000_00, billDays: -3, dueDays: 27 },
	{ code: 'DEMO/BILL/M093/0001', expenseAccountCode: null, subtotal: 2_000_000_00, taxTotal: 220_000_00, billDays: -20, dueDays: 10 },
	{ code: 'DEMO/BILL/M093/0002', expenseAccountCode: null, subtotal: 750_000_00, taxTotal: 82_500_00, billDays: -10, dueDays: 20 },
] as const;
const DEMO_SUPPLIER_CODE = 'HIT';

/** Every demo account, in code order (deterministic, hand-written, no faker). */
export function demoExpenseAccounts(): { code: string; name: string }[] {
	return COST_KINDS.flatMap((kind, kindIndex) =>
		UNITS.map((unit, unitIndex) => {
			const n = kindIndex * UNITS.length + unitIndex + 1;
			return { code: `6-9${String(n).padStart(3, '0')}`, name: `Beban ${kind} - ${unit}` };
		}),
	);
}

/** Jakarta business date `days` from today. */
function businessDate(days: number): string {
	return new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Detail expense accounts for the searchable account picker (M09-2,
 * ERP-0211): pushes the chart past 100 accounts so an account outside the
 * first page can only be found by searching, plus one draft supplier bill
 * that carries its own expense account, and two draft bills of the same
 * supplier for the supplier payment screen (M09-3, ERP-0213).
 *
 * @remarks
 * Dev only. Idempotent on `(organization, code)` for accounts and on the demo
 * bill code; existing rows are never touched. Runs after the core chart and
 * the demo suppliers. Amounts are integer IDR minor units (ADR-0002).
 */
export async function seedChartOfAccountsDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Chart of accounts demo skipped in production');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	if (!organization) {
		logger.info('Organization not found; skipping chart of accounts demo');
		return;
	}

	const findAccount = async (code: string) => {
		const [row] = await drizzleDB
			.select({ id: chartOfAccounts.id, level: chartOfAccounts.level })
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.organizationId, organization.id),
					eq(chartOfAccounts.code, code),
					isNull(chartOfAccounts.deletedAt),
				),
			)
			.limit(1);
		return row ?? null;
	};

	const root = await findAccount(DEMO_HEADER.parentCode);
	if (!root) {
		logger.info('Core chart of accounts missing; skipping chart of accounts demo');
		return;
	}

	let inserted = 0;
	const insertAccount = async (input: { code: string; name: string; isPostable: boolean; parent: { id: string; level: number } }) => {
		const now = new Date();
		const [created] = await drizzleDB
			.insert(chartOfAccounts)
			.values({
				organizationId: organization.id,
				code: input.code,
				name: input.name,
				accountType: 'expense',
				normalBalance: 'debit',
				parentAccountId: input.parent.id,
				level: input.parent.level + 1,
				isPostable: input.isPostable,
				isSystem: false,
				isActive: true,
				cashFlowCategory: input.isPostable ? 'operating' : null,
				description: null,
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: chartOfAccounts.id, level: chartOfAccounts.level });
		inserted += 1;
		return created!;
	};

	const header =
		(await findAccount(DEMO_HEADER.code)) ??
		(await insertAccount({ code: DEMO_HEADER.code, name: DEMO_HEADER.name, isPostable: false, parent: root }));
	for (const account of demoExpenseAccounts()) {
		if (await findAccount(account.code)) continue;
		await insertAccount({ ...account, isPostable: true, parent: header });
	}

	let billsInserted = 0;
	const [supplier] = await drizzleDB
		.select({ id: supplierCompanies.id })
		.from(supplierCompanies)
		.where(and(eq(supplierCompanies.code, DEMO_SUPPLIER_CODE), isNull(supplierCompanies.deletedAt)))
		.limit(1);
	for (const bill of DEMO_BILLS) {
		const [existingBill] = await drizzleDB
			.select({ id: supplierBills.id })
			.from(supplierBills)
			.where(and(eq(supplierBills.code, bill.code), isNull(supplierBills.deletedAt)))
			.limit(1);
		if (existingBill) continue;
		const expenseAccount = bill.expenseAccountCode ? await findAccount(bill.expenseAccountCode) : null;
		if (!supplier || (bill.expenseAccountCode && !expenseAccount)) {
			logger.info({ code: bill.code }, 'Demo bill skipped: the demo supplier or expense account is missing');
			continue;
		}
		const now = new Date();
		await drizzleDB.insert(supplierBills).values({
			organizationId: organization.id,
			code: bill.code,
			supplierCompanyId: supplier.id,
			billDate: businessDate(bill.billDays),
			dueDate: businessDate(bill.dueDays),
			subtotal: bill.subtotal,
			taxTotal: bill.taxTotal,
			grandTotal: bill.subtotal + bill.taxTotal,
			paidTotal: 0,
			outstandingTotal: 0,
			currencyCode: 'IDR',
			status: 'draft',
			expenseAccountId: expenseAccount?.id ?? null,
			createdAt: now,
			updatedAt: now,
		});
		billsInserted += 1;
	}

	logger.info({ accountsInserted: inserted, billsInserted }, 'Chart of accounts demo seeded');
}
