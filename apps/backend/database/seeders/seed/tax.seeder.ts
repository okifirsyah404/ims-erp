import { rupiah } from '@ims-erp/common/money';
import { and, eq, gt, isNotNull, isNull, notInArray, sql } from 'drizzle-orm';
import pino from 'pino';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleDB } from '../../../drizzle/db';
import {
	pph21Brackets,
	pph21Ptkp,
	taxes,
	taxRecords,
	WITHHOLDING_CUSTOMER_COUNTERPARTY,
	withholdingTaxRecords,
} from '../../../drizzle/schemas/tax.schema';
import { organizations } from '../../../drizzle/schemas/auth.schema';
import { invoices, receipts } from '../../../drizzle/schemas/sale.schema';
import { TaxCodeNumberingRepository } from '../../../src/app/tax/repositories/code-numbering.repository';
import { TaxRepository } from '../../../src/app/tax/repositories/tax.repository';
import { ExportedTaxService } from '../../../src/app/tax/services/exported-tax.service';
import { TaxNumberingService } from '../../../src/app/tax/services/tax-numbering.service';
import { baseFromTaxMinor, computeTaxAmountMinor } from '../../../src/app/tax/utils/tax-math';
import { resolveSeedOrganization, SEED_ORGANIZATION_SLUG } from './organization.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * Placeholder tax rates (plan D18). These are NOT confirmed by finance or the
 * tax authority. Replace them through the tax parameter screen before any
 * filing. Keyed on `(code, effectiveFrom)` so re-runs insert nothing new.
 */
const SEED_TAX_TYPES = [
	{
		code: 'PPN',
		name: 'PPN (placeholder 11%)',
		taxType: 'ppn_output',
		rate: '11.0000',
		baseType: 'gross',
		isInclusive: false,
	},
	{
		// M10-1: the input-VAT direction, so both PPN kinds show in the list.
		code: 'PPN_IN',
		name: 'PPN Masukan (placeholder 11%)',
		taxType: 'ppn_input',
		rate: '11.0000',
		baseType: 'gross',
		isInclusive: false,
	},
	{
		code: 'PPH23',
		name: 'PPh 23 (placeholder 2%)',
		taxType: 'pph',
		rate: '2.0000',
		baseType: 'gross',
		isInclusive: false,
	},
	{
		code: 'PPH4_2',
		name: 'PPh 4(2) (placeholder 10%)',
		taxType: 'pph',
		rate: '10.0000',
		baseType: 'gross',
		isInclusive: false,
	},
] as const;

const SEED_EFFECTIVE_FROM = '2026-01-01';

/**
 * Seeds placeholder tax rate rows for the seed organization.
 *
 * @remarks
 * Idempotent: existing live rows for the same code and start date are left
 * untouched, so running `drizzle:seed` twice changes nothing.
 */
/**
 * Full tax seed for local development: the reference data
 * ({@link seedTaxTypes}, {@link seedPph21Statutory}) plus the demo working
 * paper and withholding samples. The startup seed runs only the reference
 * part (`database/startup/initial-seed.ts`).
 */
export async function seedTax(): Promise<void> {
	const org = await resolveSeedOrganization();
	if (!org) {
		throw new Error('Seed organization missing; run organization seeder first');
	}
	await seedTaxTypes();
	await seedDraftTaxRecordDemo(org.id, new Date());
	await seedPph21Statutory();
	await seedWithholdingSamples(org.id);
}

/**
 * Tax types and rates of the seed organization (reference data, every
 * environment). Idempotent on (organization, code, effective date); an
 * existing row is never changed.
 *
 * @returns rows inserted
 */
export async function seedTaxTypes(): Promise<number> {
	const org = await resolveSeedOrganization();
	if (!org) {
		throw new Error('Seed organization missing; run organization seeder first');
	}

	const now = new Date();
	let inserted = 0;
	for (const row of SEED_TAX_TYPES) {
		const [existing] = await drizzleDB
			.select({ id: taxes.id })
			.from(taxes)
			.where(
				and(
					eq(taxes.organizationId, org.id),
					eq(taxes.code, row.code),
					eq(taxes.effectiveFrom, SEED_EFFECTIVE_FROM),
					isNull(taxes.deletedAt),
				),
			)
			.limit(1);
		if (existing) continue;

		await drizzleDB.insert(taxes).values({
			organizationId: org.id,
			code: row.code,
			name: row.name,
			taxType: row.taxType,
			rate: row.rate,
			baseType: row.baseType,
			isInclusive: row.isInclusive,
			effectiveFrom: SEED_EFFECTIVE_FROM,
			effectiveTo: null,
			isActive: true,
			createdAt: now,
			updatedAt: now,
		});
		inserted += 1;
	}

	logger.info({ inserted }, 'Tax types seeded');
	return inserted;
}

/** Demo draft working paper for M10-2 (OC2): PPN, November 2026. */
const DEMO_TAX_RECORD = {
	code: 'TR-202611-DEMOM102',
	taxCode: 'PPN',
	periodYear: 2026,
	periodMonth: 11,
	taxableBase: rupiah(10_000_000),
} as const;

/**
 * Seeds one draft PPN working paper (DPP Rp 10.000.000, PPN 11% =
 * Rp 1.100.000) so editing its base shows the recalculated tax (M10-2 UAT).
 *
 * @remarks
 * The tax is computed with the same rule as the service, never typed.
 * Idempotent on (organization, tax type, period), the live unique index, so
 * a second run inserts nothing and leaves an edited row as it is.
 */
async function seedDraftTaxRecordDemo(organizationId: string, now: Date): Promise<void> {
	const [type] = await drizzleDB
		.select({ id: taxes.id, rate: taxes.rate })
		.from(taxes)
		.where(
			and(
				eq(taxes.organizationId, organizationId),
				eq(taxes.code, DEMO_TAX_RECORD.taxCode),
				eq(taxes.effectiveFrom, SEED_EFFECTIVE_FROM),
				isNull(taxes.deletedAt),
			),
		)
		.limit(1);
	if (!type) throw new Error('Seed PPN rate missing; tax types must be seeded first');

	const [existing] = await drizzleDB
		.select({ id: taxRecords.id })
		.from(taxRecords)
		.where(
			and(
				eq(taxRecords.organizationId, organizationId),
				eq(taxRecords.taxTypeId, type.id),
				eq(taxRecords.periodYear, DEMO_TAX_RECORD.periodYear),
				eq(taxRecords.periodMonth, DEMO_TAX_RECORD.periodMonth),
				isNull(taxRecords.deletedAt),
			),
		)
		.limit(1);
	if (existing) {
		logger.info({ inserted: 0 }, 'Draft tax record demo already present');
		return;
	}

	await drizzleDB.insert(taxRecords).values({
		organizationId,
		code: DEMO_TAX_RECORD.code,
		taxTypeId: type.id,
		periodYear: DEMO_TAX_RECORD.periodYear,
		periodMonth: DEMO_TAX_RECORD.periodMonth,
		taxableBase: DEMO_TAX_RECORD.taxableBase,
		taxAmount: computeTaxAmountMinor(DEMO_TAX_RECORD.taxableBase, type.rate),
		filingStatus: 'draft',
		notes: 'Demo M10-2: ubah DPP menjadi Rp 12.000.000, pajak menjadi Rp 1.320.000.',
		createdAt: now,
		updatedAt: now,
	});
	logger.info({ inserted: 1 }, 'Draft tax record demo seeded');
}

/** Rupiah to minor units. */
const rp = (rupiah: number) => rupiah * 100;

/**
 * Withholding rows as entered from the screen (M10-3, OC3), with the bupot
 * period the service would derive: one in December 2026 (the UAT case, so the
 * December Coretax export is not empty), one on the last day of a month, and
 * one dated in January 2027 whose period was corrected by hand to December.
 *
 * M10-9 (ERP-0257): each row carries a fictitious 16-digit NPWP, the PPh 23
 * object code and a reference document, so the December Bupot XML is a file
 * finance can try in the DJP Coretax test environment: 001 references a
 * supplier invoice (CommercialInvoice), 002 a contract, 003 has no kind and
 * exports as PaymentProof with its own code.
 */
const SEED_WITHHOLDINGS = [
	{
		code: 'SEED-WHT-001',
		counterpartyType: 'PT Contoh Vendor Instalasi',
		baseAmount: rupiah(10_000_000),
		taxAmount: rupiah(200_000),
		transactionDate: '2026-12-15',
		periodYear: 2026,
		periodMonth: 12,
		counterpartyTaxId: '0300000000000033',
		taxObjectCode: '24-104-14',
		referenceDocumentType: 'CommercialInvoice',
		referenceDocumentNumber: 'INV/VI/2026/1201',
		referenceDocumentDate: '2026-12-10',
	},
	{
		code: 'SEED-WHT-002',
		counterpartyType: 'CV Contoh Jasa Teknik',
		baseAmount: rupiah(5_000_000),
		taxAmount: rupiah(100_000),
		transactionDate: '2026-01-31',
		periodYear: 2026,
		periodMonth: 1,
		counterpartyTaxId: '0400000000000044',
		taxObjectCode: '24-104-14',
		referenceDocumentType: 'Contract',
		referenceDocumentNumber: 'SPK/JT/2026/007',
		referenceDocumentDate: '2026-01-05',
	},
	{
		code: 'SEED-WHT-003',
		counterpartyType: 'PT Contoh Konsultan',
		baseAmount: rupiah(2_500_000),
		taxAmount: rupiah(50_000),
		transactionDate: '2027-01-02',
		periodYear: 2026,
		periodMonth: 12,
		counterpartyTaxId: '0500000000000055',
		taxObjectCode: '24-104-14',
		referenceDocumentType: null,
		referenceDocumentNumber: null,
		referenceDocumentDate: null,
	},
] as const;

/**
 * Seeds sample withholding rows on the PPh 23 placeholder rate.
 *
 * @remarks
 * Anchored on the row code: a live row with the same code is left untouched,
 * so a second `drizzle:seed` inserts nothing.
 */
export async function seedWithholdingSamples(organizationId: string): Promise<void> {
	const [pph23] = await drizzleDB
		.select({ id: taxes.id })
		.from(taxes)
		.where(
			and(
				eq(taxes.organizationId, organizationId),
				eq(taxes.code, 'PPH23'),
				eq(taxes.effectiveFrom, SEED_EFFECTIVE_FROM),
				isNull(taxes.deletedAt),
			),
		)
		.limit(1);
	if (!pph23) {
		logger.warn('PPH23 seed rate missing; withholding samples skipped');
		return;
	}

	const now = new Date();
	let inserted = 0;
	let completed = 0;
	for (const row of SEED_WITHHOLDINGS) {
		const [existing] = await drizzleDB
			.select({ id: withholdingTaxRecords.id, counterpartyTaxId: withholdingTaxRecords.counterpartyTaxId })
			.from(withholdingTaxRecords)
			.where(
				and(
					eq(withholdingTaxRecords.organizationId, organizationId),
					eq(withholdingTaxRecords.code, row.code),
					isNull(withholdingTaxRecords.deletedAt),
				),
			)
			.limit(1);
		if (existing) {
			// M10-9: a row seeded by M10-3 has no Coretax data yet; complete it once.
			if (existing.counterpartyTaxId == null) {
				await drizzleDB
					.update(withholdingTaxRecords)
					.set({
						counterpartyTaxId: row.counterpartyTaxId,
						taxObjectCode: row.taxObjectCode,
						referenceDocumentType: row.referenceDocumentType,
						referenceDocumentNumber: row.referenceDocumentNumber,
						referenceDocumentDate: row.referenceDocumentDate,
						updatedAt: now,
					})
					.where(eq(withholdingTaxRecords.id, existing.id));
				completed += 1;
			}
			continue;
		}
		await drizzleDB.insert(withholdingTaxRecords).values({
			...row,
			organizationId,
			taxTypeId: pph23.id,
			createdAt: now,
			updatedAt: now,
		});
		inserted += 1;
	}
	logger.info({ inserted, completed }, 'Withholding samples seeded');
}

/** Demo customer bukti potong (ERP-0258, M10-13): the "from customers" filter is not empty on a fresh seed. */
const SEED_CUSTOMER_CREDIT = {
	code: 'SEED-WHT-CRED-001',
	invoiceCode: 'DEMO/INV/B33/0001',
	taxAmount: rupiah(200_000),
	transactionDate: '2026-12-03',
	withholdingSlipNumber: 'BP23-DEMO-0001',
} as const;

/**
 * Customer-withheld PPh 23 as our tax credit (ERP-0258, M09-17/M10-13).
 *
 * @remarks
 * Runs after the invoice demo. Two parts, both idempotent:
 * 1. One demo `withheld_from_us` row (code {@link SEED_CUSTOMER_CREDIT}) for
 *    the customer of the B-33 demo invoice: PPh 23 Rp 200.000 at the seeded
 *    2% rate, DPP Rp 10.000.000 from the same rule as the service. Anchored on
 *    the code. It has no receipt behind it (`source_module` null): paying the
 *    demo invoice in the UAT creates the real one.
 * 2. Backfill: every live, non-reversed receipt with a PPh 23 deduction
 *    recorded before ERP-0258 gets its bukti potong through
 *    `ExportedTaxService.recordCustomerWithholding` (tax numbering, same rule
 *    as a new receipt). Receipts that already have one are skipped, and the
 *    partial unique index `withholding_tax_records_credit_source_uq` rejects a
 *    second row, so a re-run inserts nothing.
 */
export async function seedCustomerWithholdingCredits(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Customer withholding credits skipped in production');
		return;
	}
	const [org] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	if (!org) throw new Error('Seed organization missing; run organization seeder first');

	const [pph23] = await drizzleDB
		.select({ id: taxes.id, rate: taxes.rate })
		.from(taxes)
		.where(
			and(
				eq(taxes.organizationId, org.id),
				eq(taxes.code, 'PPH23'),
				eq(taxes.effectiveFrom, SEED_EFFECTIVE_FROM),
				isNull(taxes.deletedAt),
			),
		)
		.limit(1);
	if (!pph23) {
		logger.warn('PPH23 seed rate missing; customer withholding credits skipped');
		return;
	}

	// 1. Demo row.
	let demo = 0;
	const [existingDemo] = await drizzleDB
		.select({ id: withholdingTaxRecords.id })
		.from(withholdingTaxRecords)
		.where(
			and(
				eq(withholdingTaxRecords.organizationId, org.id),
				eq(withholdingTaxRecords.code, SEED_CUSTOMER_CREDIT.code),
				isNull(withholdingTaxRecords.deletedAt),
			),
		)
		.limit(1);
	const [demoInvoice] = await drizzleDB
		.select({ customerId: invoices.customerId })
		.from(invoices)
		.where(and(eq(invoices.code, SEED_CUSTOMER_CREDIT.invoiceCode), isNull(invoices.deletedAt)))
		.limit(1);
	if (!existingDemo && demoInvoice?.customerId) {
		const now = new Date();
		await drizzleDB.insert(withholdingTaxRecords).values({
			organizationId: org.id,
			code: SEED_CUSTOMER_CREDIT.code,
			taxTypeId: pph23.id,
			direction: 'withheld_from_us',
			counterpartyType: WITHHOLDING_CUSTOMER_COUNTERPARTY,
			counterpartyId: demoInvoice.customerId,
			baseAmount: baseFromTaxMinor(SEED_CUSTOMER_CREDIT.taxAmount, pph23.rate),
			taxAmount: SEED_CUSTOMER_CREDIT.taxAmount,
			transactionDate: SEED_CUSTOMER_CREDIT.transactionDate,
			periodYear: 2026,
			periodMonth: 12,
			withholdingSlipNumber: SEED_CUSTOMER_CREDIT.withholdingSlipNumber,
			createdAt: now,
			updatedAt: now,
		});
		demo = 1;
	}

	// 2. Backfill receipts recorded before ERP-0258.
	const pending = await drizzleDB
		.select({
			id: receipts.id,
			organizationId: receipts.organizationId,
			receivedDate: receipts.receivedDate,
			withholdingAmount: receipts.withholdingAmount,
			withholdingTaxId: receipts.withholdingTaxId,
			withholdingSlipNumber: receipts.withholdingSlipNumber,
			customerId: invoices.customerId,
		})
		.from(receipts)
		.innerJoin(invoices, eq(invoices.id, receipts.invoiceId))
		.leftJoin(
			withholdingTaxRecords,
			and(
				eq(withholdingTaxRecords.sourceModule, 'sale'),
				eq(withholdingTaxRecords.sourceId, sql`${receipts.id}::text`),
				eq(withholdingTaxRecords.direction, 'withheld_from_us'),
				isNull(withholdingTaxRecords.deletedAt),
			),
		)
		.where(
			and(
				gt(receipts.withholdingAmount, 0),
				isNotNull(receipts.withholdingTaxId),
				notInArray(receipts.status, ['reversed', 'void']),
				isNull(receipts.deletedAt),
				isNull(withholdingTaxRecords.id),
			),
		);
	const taxContract = new ExportedTaxService(
		new TaxRepository(drizzleDB),
		new TaxNumberingService(new TaxCodeNumberingRepository(drizzleDB), { requireDocumentCode: async () => 'DEV' } as never),
	);
	for (const row of pending) {
		await drizzleDB.transaction((tx) =>
			taxContract.recordCustomerWithholding(tx as never, {
				organizationId: row.organizationId ?? org.id,
				taxTypeId: row.withholdingTaxId,
				customerId: row.customerId,
				receiptId: row.id,
				receivedDate: row.receivedDate ?? SEED_CUSTOMER_CREDIT.transactionDate,
				taxAmount: row.withholdingAmount,
				withholdingSlipNumber: row.withholdingSlipNumber,
			}),
		);
	}
	logger.info({ demo, backfilled: pending.length }, 'Customer withholding credits seeded');
}

/**
 * PTKP per status (PMK 101/PMK.010/2016, unchanged since) with the TER
 * category of PP 58/2023, which the 2024-01-01 set introduces.
 */
const PTKP_2024 = [
	{ statusCode: 'TK/0', annualAmount: rp(54_000_000), terCategory: 'A' },
	{ statusCode: 'TK/1', annualAmount: rp(58_500_000), terCategory: 'A' },
	{ statusCode: 'TK/2', annualAmount: rp(63_000_000), terCategory: 'B' },
	{ statusCode: 'TK/3', annualAmount: rp(67_500_000), terCategory: 'B' },
	{ statusCode: 'K/0', annualAmount: rp(58_500_000), terCategory: 'A' },
	{ statusCode: 'K/1', annualAmount: rp(63_000_000), terCategory: 'B' },
	{ statusCode: 'K/2', annualAmount: rp(67_500_000), terCategory: 'B' },
	{ statusCode: 'K/3', annualAmount: rp(72_000_000), terCategory: 'C' },
] as const;

/** Pasal 17 ayat (1) huruf a as amended by UU HPP (7/2021), from 2022. */
const BRACKETS_2022 = [
	{ lowerBound: 0, rate: '5.0000' },
	{ lowerBound: rp(60_000_000), rate: '15.0000' },
	{ lowerBound: rp(250_000_000), rate: '25.0000' },
	{ lowerBound: rp(500_000_000), rate: '30.0000' },
	{ lowerBound: rp(5_000_000_000), rate: '35.0000' },
] as const;

/**
 * Seeds the PPh 21 statutory tables (ERP-0138): PTKP and Pasal 17 only.
 *
 * @remarks
 * TER rates are deliberately not seeded: finance imports the official
 * PP 58/2023 table (`POST /taxes/pph21/ter-rates/import`). Global reference
 * data, keyed on the natural key, so a second run inserts nothing.
 */
export async function seedPph21Statutory(): Promise<number> {
	const now = new Date();
	let ptkp = 0;
	for (const row of PTKP_2024) {
		const [existing] = await drizzleDB
			.select({ id: pph21Ptkp.id })
			.from(pph21Ptkp)
			.where(and(eq(pph21Ptkp.statusCode, row.statusCode), eq(pph21Ptkp.effectiveFrom, '2024-01-01'), isNull(pph21Ptkp.deletedAt)))
			.limit(1);
		if (existing) continue;
		await drizzleDB.insert(pph21Ptkp).values({ ...row, effectiveFrom: '2024-01-01', createdAt: now, updatedAt: now });
		ptkp += 1;
	}
	let brackets = 0;
	for (const row of BRACKETS_2022) {
		const [existing] = await drizzleDB
			.select({ id: pph21Brackets.id })
			.from(pph21Brackets)
			.where(and(eq(pph21Brackets.lowerBound, row.lowerBound), eq(pph21Brackets.effectiveFrom, '2022-01-01'), isNull(pph21Brackets.deletedAt)))
			.limit(1);
		if (existing) continue;
		await drizzleDB.insert(pph21Brackets).values({ ...row, effectiveFrom: '2022-01-01', createdAt: now, updatedAt: now });
		brackets += 1;
	}
	logger.info({ ptkp, brackets }, 'PPh 21 statutory tables seeded (TER rows are imported, not seeded)');
	return ptkp + brackets;
}
