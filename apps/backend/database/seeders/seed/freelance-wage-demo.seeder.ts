import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { rupiah } from '@ims-erp/common/money';
import { drizzleDB } from '../../../drizzle/db';
import { organizations, users } from '../../../drizzle/schemas/auth.schema';
import { cashBankAccounts, cashBankTransactions } from '../../../drizzle/schemas/finance.schema';
import { employees, freelanceWages, workReports } from '../../../drizzle/schemas/human-resource.schema';
import { projects, siteAttendances } from '../../../drizzle/schemas/project.schema';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleTransactionRunner } from '../../../src/providers/database/transaction-runner';
import { AccountingPeriodRepository } from '../../../src/app/finance/repositories/accounting-period.repository';
import { BankAccountLinkRepository } from '../../../src/app/finance/repositories/bank-account-link.repository';
import { CashBankRepository } from '../../../src/app/finance/repositories/cash-bank.repository';
import { ChartOfAccountRepository } from '../../../src/app/finance/repositories/chart-of-account.repository';
import { FinanceCodeNumberingRepository } from '../../../src/app/finance/repositories/code-numbering.repository';
import { CostCenterRepository } from '../../../src/app/finance/repositories/cost-center.repository';
import { JournalRepository } from '../../../src/app/finance/repositories/journal.repository';
import { PostingRuleRepository } from '../../../src/app/finance/repositories/posting-rule.repository';
import { ArAccountResolverService } from '../../../src/app/finance/services/ar-account-resolver.service';
import { CashBankService } from '../../../src/app/finance/services/cash-bank.service';
import { FinanceNumberingService } from '../../../src/app/finance/services/finance-numbering.service';
import { FreelanceWageLedgerService } from '../../../src/app/finance/services/freelance-wage-ledger.service';
import { LedgerSettlementPortService } from '../../../src/app/finance/services/ledger-settlement.port.service';
import { PostingRuleService } from '../../../src/app/finance/services/posting-rule.service';
import { PostingService } from '../../../src/app/finance/services/posting.service';
import { FreelanceWageRepository } from '../../../src/app/human-resource/repositories/freelance-wage.repository';
import { ExportedFreelanceWageService } from '../../../src/app/human-resource/services/exported-freelance-wage.service';
import { FreelanceWageService } from '../../../src/app/human-resource/services/freelance-wage.service';
import { PaymentCodeNumberingRepository } from '../../../src/app/payment/repositories/code-numbering.repository';
import { PaymentRepository } from '../../../src/app/payment/repositories/payment.repository';
import { PaymentNumberingService } from '../../../src/app/payment/services/payment-numbering.service';
import { PaymentService } from '../../../src/app/payment/services/payment.service';
import { ProjectRepository } from '../../../src/app/project/repositories/project.repository';
import { ProjectLookupService } from '../../../src/app/project/services/project-lookup.service';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';
import { DEMO_PROJECT_CODE, DEMO_SITE_RADIUS_METERS, demoOfficeSiteId } from './project-demo.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * Fixed demo data of M09-18 (A-10). November 2026 is the open demo month
 * (`accounting-period-demo`), so every date sits in it.
 */
const DEMO = {
	/** Ade: daily freelancer, 5 valid days left unpaid for the UAT (Bella pays). */
	adeCode: 'DEMO-M0918-ADE',
	adeDays: ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'],
	/** A lump-sum freelancer whose one job is already paid (journal, project cost, payment). */
	lumpCode: 'DEMO-M0918-BRG',
	lumpJob: 'Tarik kabel dan pasang 4 reader lantai 2 (demo M09-18)',
	lumpDate: '2026-11-20',
	/** Owner capital paid into the main bank so the demo payments have funds. */
	capitalReference: 'DEMO-M0918-MODAL',
	capitalDate: '2026-11-02',
	capitalAmount: rupiah(25_000_000),
	bankCode: 'BANK-BCA',
	financeEmail: 'bella.seed@example.com',
} as const;

const RATE = rupiah(200_000);
const LUMP_AMOUNT = rupiah(1_500_000);

/**
 * Freelance wages demo (M09-18, A-10).
 *
 * @remarks
 * - Dev only. Runs after `seedAccountingPeriodDemo` (open November 2026), the
 *   chart of accounts (the `freelance_wage_*` rules) and the demo project.
 * - Ade (`DEMO-M0918-ADE`, daily Rp 200.000) gets accepted check-ins and
 *   daily reports on 23–27 November: the recap shows 5 valid days × Rp
 *   200.000 unpaid, for the UAT "Bella Bayar".
 * - The lump-sum freelancer (`DEMO-M0918-BRG`) has one job paid through the
 *   real chain (wage, accrual journal, labor cost of `PRJ-DEMO-001`,
 *   executed payment), so the paid state and the project cost are visible.
 * - `BANK-BCA` gets an owner capital deposit (Dr bank / Cr Modal Disetor)
 *   anchored on its reference, so payments do not hit insufficient funds.
 * - Idempotent: employees on their codes, the deposit on its reference, the
 *   paid job on its wage row; a second run inserts nothing.
 * - The seeder runs outside the DI container, so the chain is wired by hand
 *   over `drizzleDB` (as `fixed-asset-demo`); numbering gets stub codes.
 */
export async function seedFreelanceWageDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Freelance wage demo skipped in production');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	const [actor] = await drizzleDB.select({ id: users.id }).from(users).where(eq(users.email, DEMO.financeEmail)).limit(1);
	const [project] = await drizzleDB
		.select({ id: projects.id, picUserId: projects.picUserId })
		.from(projects)
		.where(and(eq(projects.code, DEMO_PROJECT_CODE), isNull(projects.deletedAt)))
		.limit(1);
	const [bank] = organization
		? await drizzleDB
				.select({ id: cashBankAccounts.id })
				.from(cashBankAccounts)
				.where(and(eq(cashBankAccounts.organizationId, organization.id), eq(cashBankAccounts.code, DEMO.bankCode), isNull(cashBankAccounts.deletedAt)))
				.limit(1)
		: [];
	if (!organization || !actor || !project?.picUserId || !bank) {
		logger.info('Freelance wage demo skipped: organization, Bella, the demo project or BANK-BCA is missing');
		return;
	}

	// --- wiring (outside DI) ---------------------------------------------------
	const accounts = new ChartOfAccountRepository(drizzleDB);
	const rules = new PostingRuleService(new PostingRuleRepository(drizzleDB), accounts);
	const company = { requireDocumentCode: async () => 'DEV' } as never;
	const orgCode = { requireOrganizationCode: async () => 'DEV' } as never;
	const financeNumbering = new FinanceNumberingService(new FinanceCodeNumberingRepository(drizzleDB), company);
	const posting = new PostingService(
		drizzleDB,
		accounts,
		new JournalRepository(drizzleDB),
		new AccountingPeriodRepository(drizzleDB),
		financeNumbering,
		new CostCenterRepository(drizzleDB),
		rules,
	);
	const cashBank = new CashBankService(drizzleDB, new CashBankRepository(drizzleDB), new BankAccountLinkRepository(drizzleDB), posting, financeNumbering);
	// Only the cash movement and the counterpart resolution run for a freelance wage.
	const settlement = new LedgerSettlementPortService(
		{} as never,
		{} as never,
		{} as never,
		{} as never,
		cashBank,
		new ArAccountResolverService(rules),
		posting,
	);
	const wageRepository = new FreelanceWageRepository(drizzleDB);
	const payments = new PaymentService(
		drizzleDB,
		new PaymentRepository(drizzleDB),
		settlement,
		new PaymentNumberingService(new PaymentCodeNumberingRepository(drizzleDB), company, orgCode),
		undefined,
		undefined,
		new ExportedFreelanceWageService(wageRepository),
	);

	// --- funds ----------------------------------------------------------------
	let deposits = 0;
	const [deposit] = await drizzleDB
		.select({ id: cashBankTransactions.id })
		.from(cashBankTransactions)
		.where(and(eq(cashBankTransactions.cashBankAccountId, bank.id), eq(cashBankTransactions.referenceNumber, DEMO.capitalReference)))
		.limit(1);
	if (!deposit) {
		const capital = await accounts.findAccountByCode(organization.id, '3-1000');
		if (!capital) {
			logger.info('Freelance wage demo skipped: account 3-1000 is missing');
			return;
		}
		await cashBank.postMovement(
			{ organizationId: organization.id, actorUserId: actor.id },
			{
				cashBankAccountId: bank.id,
				transactionDate: DEMO.capitalDate,
				direction: 'in',
				amount: DEMO.capitalAmount,
				description: 'Setoran modal pemilik (demo M09-18)',
				referenceNumber: DEMO.capitalReference,
				counterpartAccountId: capital.id,
				sourceType: 'cash_bank_transaction',
				sourceId: null,
			},
		);
		deposits = 1;
	}

	// --- freelancers ------------------------------------------------------------
	const ensureFreelancer = async (code: string, fullName: string, rateType: 'daily' | 'lump_sum') => {
		const [existing] = await drizzleDB
			.select()
			.from(employees)
			.where(and(eq(employees.employeeCode, code), isNull(employees.deletedAt)))
			.limit(1);
		if (existing) return { employee: existing, created: false };
		const now = new Date();
		const [created] = await drizzleDB
			.insert(employees)
			.values({
				organizationId: organization.id,
				employeeCode: code,
				fullName,
				employmentStatus: 'active',
				employmentType: 'freelance',
				workType: 'onsite',
				placement: 'field',
				freelanceRateType: rateType,
				freelanceDailyRate: rateType === 'daily' ? RATE : null,
				createdAt: now,
				updatedAt: now,
			})
			.returning();
		return { employee: created, created: true };
	};

	const ade = await ensureFreelancer(DEMO.adeCode, 'Ade Teknisi Lepas (M09-18)', 'daily');
	if (ade.created) {
		const now = new Date();
		// Accepted check-ins (the device owner is the project PIC; the column needs a login) and the day's report.
		const demoSiteId = await demoOfficeSiteId(project.id);
		await drizzleDB.insert(siteAttendances).values(
			DEMO.adeDays.map((day) => ({
				organizationId: organization.id,
				projectId: project.id,
				employeeId: ade.employee.id,
				userId: project.picUserId!,
				businessDate: day,
				checkInAt: new Date(`${day}T08:10:00+07:00`),
				latitude: '-6.1753920',
				longitude: '106.8271530',
				distanceMeters: '28.00',
				radiusMeters: DEMO_SITE_RADIUS_METERS,
				// ERP-0330: measured against the demo office site.
				siteId: demoSiteId,
				status: 'verified' as const,
				selfieKey: 'demo/m0918/selfie-placeholder.jpg',
				selfieContentType: 'image/jpeg',
				note: 'Demo M09-18',
				createdAt: now,
				updatedAt: now,
			})),
		);
		await drizzleDB.insert(workReports).values(
			DEMO.adeDays.map((day) => ({
				organizationId: organization.id,
				employeeId: ade.employee.id,
				reportDate: day,
				workDone: 'Instalasi reader dan kabel di PRJ-DEMO-001 (demo M09-18)',
				projectId: project.id,
				hoursWorked: '8.00',
				submittedAt: new Date(`${day}T17:30:00+07:00`),
				isLate: false,
				createdAt: now,
				updatedAt: now,
			})),
		);
	}

	const lump = await ensureFreelancer(DEMO.lumpCode, 'Demo Borongan (M09-18)', 'lump_sum');
	const [paidJob] = await drizzleDB
		.select({ id: freelanceWages.id })
		.from(freelanceWages)
		.where(and(eq(freelanceWages.employeeId, lump.employee.id), isNull(freelanceWages.deletedAt)))
		.limit(1);
	let paid = 0;
	if (!paidJob) {
		const service = new FreelanceWageService(
			wageRepository,
			{ listFreelance: async () => [lump.employee] },
			{ summary: async () => ({ from: '', to: '', reportsRequired: true, rows: [], totalAmount: 0, totalUnpaid: 0 }) },
			new ProjectLookupService(new ProjectRepository(drizzleDB)),
			new FreelanceWageLedgerService(posting),
			payments,
			drizzleTransactionRunner(drizzleDB),
		);
		await service.pay(
			{ actorUserId: actor.id, scope: { organizationId: organization.id, all: false }, canReadPrivate: false },
			{
				rateType: 'lump_sum',
				employeeId: lump.employee.id,
				projectId: project.id,
				amount: LUMP_AMOUNT,
				description: DEMO.lumpJob,
				cashBankAccountId: bank.id,
				paymentDate: DEMO.lumpDate,
				paymentMethod: 'bank_transfer',
				notes: null,
			},
		);
		paid = 1;
	}
	logger.info(
		{ deposits, freelancers: Number(ade.created) + Number(lump.created), paidJobs: paid },
		'Freelance wage demo seeded',
	);
}
