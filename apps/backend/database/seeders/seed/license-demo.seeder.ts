import { and, asc, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { customers } from '../../../drizzle/schemas/customer.schema';
import { licenseApplications, licenseContracts, licenseKeys } from '../../../drizzle/schemas/project.schema';
import { isProductionEnv } from '../../../config/providers/env';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** Anchor of the demo application (B-14): the seeder writes it once. */
const DEMO_APPLICATION_CODE = 'DEMO-B14';
/** A demo-only code, outside the numbering series, so real numbers stay gap-free. */
const DEMO_CONTRACT_CODE = 'DEMO/LIC/B14/0001';
/** Demo vendor key (a third-party application's key is typed in). */
const DEMO_KEY = 'DEMO-B14-VENDOR-0001';

/**
 * One active license contract over a leap day, for the B-14 screens (T-2,
 * T-3): 1 Mar 2027 – 29 Feb 2028, annual, with one vendor key.
 *
 * @remarks
 * - Dev only; idempotent on {@link DEMO_APPLICATION_CODE} and
 *   {@link DEMO_CONTRACT_CODE}.
 * - **Renew** on the contract drafts 1 Mar 2028 – 28 Feb 2029 (calendar
 *   year); activating that draft early keeps the key on this contract until
 *   1 Mar 2028. The application has a contract, so its code and source are
 *   locked on the applications page.
 * - Skipped until an active customer exists in CRM (no customer is seeded,
 *   ERP-0114); a later run inserts it.
 * - Not in the document registry: the registry entry is made when a
 *   contract is activated in the app.
 */
export async function seedLicenseDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('License demo skipped in production');
		return;
	}
	const [customer] = await drizzleDB
		.select({ id: customers.id, name: customers.name })
		.from(customers)
		.where(and(eq(customers.status, 'active'), isNull(customers.deletedAt)))
		.orderBy(asc(customers.createdAt))
		.limit(1);
	if (!customer) {
		logger.info('License demo skipped: no active customer yet (create one in CRM, then seed again)');
		return;
	}

	let inserted = 0;
	const now = new Date();
	let [application] = await drizzleDB
		.select({ id: licenseApplications.id })
		.from(licenseApplications)
		.where(and(eq(licenseApplications.code, DEMO_APPLICATION_CODE), isNull(licenseApplications.deletedAt)))
		.limit(1);
	if (!application) {
		[application] = await drizzleDB
			.insert(licenseApplications)
			.values({
				code: DEMO_APPLICATION_CODE,
				name: 'Contoh: Software akses kontrol (B-14)',
				vendor: 'Vendor demo',
				source: 'third_party',
				description: 'Lisensi contoh untuk kalender perpanjangan dan kunci kode (B-14).',
				status: 'active',
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: licenseApplications.id });
		inserted += 1;
	}

	const [existing] = await drizzleDB
		.select({ id: licenseContracts.id })
		.from(licenseContracts)
		.where(and(eq(licenseContracts.code, DEMO_CONTRACT_CODE), isNull(licenseContracts.deletedAt)))
		.limit(1);
	if (!existing) {
		const [contract] = await drizzleDB
			.insert(licenseContracts)
			.values({
				code: DEMO_CONTRACT_CODE,
				customerId: customer.id,
				customerName: customer.name,
				licenseApplicationId: application!.id,
				packageName: 'Paket tahunan 10 pintu',
				startDate: '2027-03-01',
				endDate: '2028-02-29',
				billingCycle: 'annual',
				contractValue: 1_200_000_000,
				currencyCode: 'IDR',
				status: 'active',
				activatedAt: now,
				notes: 'Demo B-14: periode melewati 29 Februari.',
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: licenseContracts.id });
		await drizzleDB.insert(licenseKeys).values({
			licenseContractId: contract!.id,
			licenseKey: DEMO_KEY,
			keySource: 'vendor',
			maxActivations: 10,
			expiresOn: '2028-02-29',
			status: 'active',
			createdAt: now,
			updatedAt: now,
		});
		inserted += 1;
	}
	logger.info({ inserted, customer: customer.name }, 'License demo seeded');
}
