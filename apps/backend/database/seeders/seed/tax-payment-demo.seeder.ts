import { rupiah } from '@ims-erp/common/money';
import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleDB } from '../../../drizzle/db';
import { organizations, users } from '../../../drizzle/schemas/auth.schema';
import { cashBankAccounts } from '../../../drizzle/schemas/finance.schema';
import { taxes, taxPayments, taxRecords, withholdingTaxRecords } from '../../../drizzle/schemas/tax.schema';
import { drizzleTransactionRunner } from '../../../src/providers/database/transaction-runner';
import { AccountingPeriodRepository } from '../../../src/app/finance/repositories/accounting-period.repository';
import { BankAccountLinkRepository } from '../../../src/app/finance/repositories/bank-account-link.repository';
import { CashBankRepository } from '../../../src/app/finance/repositories/cash-bank.repository';
import { ChartOfAccountRepository } from '../../../src/app/finance/repositories/chart-of-account.repository';
import { FinanceCodeNumberingRepository } from '../../../src/app/finance/repositories/code-numbering.repository';
import { CostCenterRepository } from '../../../src/app/finance/repositories/cost-center.repository';
import { JournalRepository } from '../../../src/app/finance/repositories/journal.repository';
import { PostingRuleRepository } from '../../../src/app/finance/repositories/posting-rule.repository';
import { CashBankService } from '../../../src/app/finance/services/cash-bank.service';
import { FinanceNumberingService } from '../../../src/app/finance/services/finance-numbering.service';
import { PostingRuleService } from '../../../src/app/finance/services/posting-rule.service';
import { PostingService } from '../../../src/app/finance/services/posting.service';
import { TaxLedgerService } from '../../../src/app/finance/services/tax-ledger.service';
import { TaxCodeNumberingRepository } from '../../../src/app/tax/repositories/code-numbering.repository';
import { TaxRepository } from '../../../src/app/tax/repositories/tax.repository';
import { ExportedTaxService } from '../../../src/app/tax/services/exported-tax.service';
import { TaxNumberingService } from '../../../src/app/tax/services/tax-numbering.service';
import { computeTaxAmountMinor } from '../../../src/app/tax/utils/tax-math';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

const SEED_EFFECTIVE_FROM = '2026-01-01';

/**
 * The M10-11 demo (ERP-0259, KF-T1). November 2026 is the open demo month
 * (`accounting-period-demo`), October 2026 is locked, so the October PPN is
 * paid on a November date, the way a month's tax is deposited in the next.
 */
const DEMO = {
	actorEmail: 'aqim.seed@example.com',
	cashCode: 'CASH',
	/** UAT 1 → 2: PPh 23 November 2026, Rp 600.000 owed, nothing paid yet. */
	pph23: {
		code: 'TR-202611-DEMOM1011',
		taxCode: 'PPH23',
		periodYear: 2026,
		periodMonth: 11,
		taxableBase: rupiah(30_000_000),
		notes: 'Demo M10-11: setor Rp 600.000 dari Keuangan → sisa 0, pemotongan November Dibayar.',
	},
	/** Our withholdings behind it (Rp 400.000 + Rp 200.000), verified. */
	withholdings: [
		{
			code: 'SEED-WHT-M1011-1',
			counterpartyType: 'PT Contoh Vendor Instalasi',
			counterpartyTaxId: '0300000000000033',
			baseAmount: rupiah(20_000_000),
			taxAmount: rupiah(400_000),
			transactionDate: '2026-11-12',
		},
		{
			code: 'SEED-WHT-M1011-2',
			counterpartyType: 'CV Contoh Jasa Teknik',
			counterpartyTaxId: '0400000000000044',
			baseAmount: rupiah(10_000_000),
			taxAmount: rupiah(200_000),
			transactionDate: '2026-11-20',
		},
	],
	/** A settled example: PPN October 2026, Rp 1.100.000, paid in full. */
	ppn: {
		code: 'TR-202610-DEMOM1011',
		taxCode: 'PPN',
		periodYear: 2026,
		periodMonth: 10,
		taxableBase: rupiah(10_000_000),
		notes: 'Demo M10-11: PPN Oktober sudah disetor lunas (contoh Lunas).',
		paymentDate: '2026-11-10',
		reference: 'SEED-M10-11-NTPN-PPN-2610',
	},
} as const;

/**
 * Seeds the owed / paid / remaining demo of the tax recap (M10-11, A-10).
 *
 * @remarks
 * - Dev only. Runs after `seedTax` (rates), `seedAccountingPeriodDemo` (open
 *   November 2026) and `seedCashTransferDemo` (CASH funded).
 * - PPh 23 November 2026: a verified recap of Rp 600.000 and two verified
 *   withholdings of ours that add up to it, nothing paid (UAT 1 → 2).
 * - PPN October 2026: a verified recap of Rp 1.100.000 paid in full through
 *   `TaxLedgerService.payTax` from CASH on 10 November, so the deposit, the
 *   cash movement and its journal are the real ones (shows "Paid").
 * - The seeder runs outside the DI container, so the chain is wired by hand.
 * - Idempotent: recaps on (tax type, period), withholdings on their code, the
 *   deposit skipped when the October recap already has a posted one.
 */
export async function seedTaxPaymentDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Tax payment demo skipped in production');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	const [actor] = await drizzleDB.select({ id: users.id }).from(users).where(eq(users.email, DEMO.actorEmail)).limit(1);
	if (!organization || !actor) {
		logger.info('Tax payment demo skipped: the seed organization or owner is missing');
		return;
	}
	const organizationId = organization.id;
	const now = new Date();

	const rate = async (code: string) => {
		const [row] = await drizzleDB
			.select({ id: taxes.id, rate: taxes.rate })
			.from(taxes)
			.where(
				and(
					eq(taxes.organizationId, organizationId),
					eq(taxes.code, code),
					eq(taxes.effectiveFrom, SEED_EFFECTIVE_FROM),
					isNull(taxes.deletedAt),
				),
			)
			.limit(1);
		return row ?? null;
	};
	const pph23 = await rate(DEMO.pph23.taxCode);
	const ppn = await rate(DEMO.ppn.taxCode);
	if (!pph23 || !ppn) {
		logger.info('Tax payment demo skipped: the seeded PPH23/PPN rates are missing');
		return;
	}

	/** The verified recap of a type and period, inserted once. */
	const ensureRecap = async (
		type: { id: string; rate: string },
		recap: { code: string; periodYear: number; periodMonth: number; taxableBase: number; notes: string },
	): Promise<{ id: string; inserted: boolean }> => {
		const [existing] = await drizzleDB
			.select({ id: taxRecords.id })
			.from(taxRecords)
			.where(
				and(
					eq(taxRecords.organizationId, organizationId),
					eq(taxRecords.taxTypeId, type.id),
					eq(taxRecords.periodYear, recap.periodYear),
					eq(taxRecords.periodMonth, recap.periodMonth),
					isNull(taxRecords.deletedAt),
				),
			)
			.limit(1);
		if (existing) return { id: existing.id, inserted: false };
		const [created] = await drizzleDB
			.insert(taxRecords)
			.values({
				organizationId,
				code: recap.code,
				taxTypeId: type.id,
				periodYear: recap.periodYear,
				periodMonth: recap.periodMonth,
				taxableBase: recap.taxableBase,
				taxAmount: computeTaxAmountMinor(recap.taxableBase, type.rate),
				filingStatus: 'verified',
				verifiedBy: actor.id,
				notes: recap.notes,
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: taxRecords.id });
		return { id: created!.id, inserted: true };
	};

	let inserted = 0;
	if ((await ensureRecap(pph23, DEMO.pph23)).inserted) inserted += 1;
	for (const row of DEMO.withholdings) {
		const [existing] = await drizzleDB
			.select({ id: withholdingTaxRecords.id })
			.from(withholdingTaxRecords)
			.where(
				and(
					eq(withholdingTaxRecords.organizationId, organizationId),
					eq(withholdingTaxRecords.code, row.code),
					isNull(withholdingTaxRecords.deletedAt),
				),
			)
			.limit(1);
		if (existing) continue;
		await drizzleDB.insert(withholdingTaxRecords).values({
			...row,
			organizationId,
			taxTypeId: pph23.id,
			periodYear: DEMO.pph23.periodYear,
			periodMonth: DEMO.pph23.periodMonth,
			status: 'verified',
			taxObjectCode: '24-104-14',
			referenceDocumentType: 'CommercialInvoice',
			referenceDocumentNumber: `INV/${row.code}`,
			referenceDocumentDate: row.transactionDate,
			createdAt: now,
			updatedAt: now,
		});
		inserted += 1;
	}

	const ppnRecap = await ensureRecap(ppn, DEMO.ppn);
	if (ppnRecap.inserted) inserted += 1;
	const [paid] = await drizzleDB
		.select({ id: taxPayments.id })
		.from(taxPayments)
		.where(
			and(
				eq(taxPayments.organizationId, organizationId),
				eq(taxPayments.taxRecordId, ppnRecap.id),
				eq(taxPayments.status, 'posted'),
				isNull(taxPayments.deletedAt),
			),
		)
		.limit(1);
	const [cash] = await drizzleDB
		.select({ id: cashBankAccounts.id })
		.from(cashBankAccounts)
		.where(
			and(
				eq(cashBankAccounts.organizationId, organizationId),
				eq(cashBankAccounts.code, DEMO.cashCode),
				isNull(cashBankAccounts.employeeId),
				isNull(cashBankAccounts.deletedAt),
			),
		)
		.limit(1);
	if (!paid && cash) {
		const accounts = new ChartOfAccountRepository(drizzleDB);
		const numbering = new FinanceNumberingService(new FinanceCodeNumberingRepository(drizzleDB), {
			requireDocumentCode: async () => 'DEV',
		} as never);
		const rules = new PostingRuleService(new PostingRuleRepository(drizzleDB), accounts);
		const journal = new JournalRepository(drizzleDB);
		const periods = new AccountingPeriodRepository(drizzleDB);
		const posting = new PostingService(drizzleDB, accounts, journal, periods, numbering, new CostCenterRepository(drizzleDB), rules);
		const cashBank = new CashBankService(
			drizzleDB,
			new CashBankRepository(drizzleDB),
			new BankAccountLinkRepository(drizzleDB),
			posting,
			numbering,
		);
		const taxContract = new ExportedTaxService(
			new TaxRepository(drizzleDB),
			new TaxNumberingService(new TaxCodeNumberingRepository(drizzleDB), { requireDocumentCode: async () => 'DEV' } as never),
		);
		const ledger = new TaxLedgerService(drizzleTransactionRunner(drizzleDB), periods, journal, rules, posting, cashBank, taxContract);
		await ledger.payTax(
			{ organizationId, actorUserId: actor.id },
			{
				taxRecordId: ppnRecap.id,
				cashBankAccountId: cash.id,
				paymentDate: DEMO.ppn.paymentDate,
				amount: computeTaxAmountMinor(DEMO.ppn.taxableBase, ppn.rate),
				reference: DEMO.ppn.reference,
			},
		);
		inserted += 1;
	} else if (!cash) {
		logger.info('Tax payment demo: the seeded CASH account is missing; the October PPN stays unpaid');
	}
	logger.info({ inserted }, 'Tax payment demo seeded');
}
