import { rupiah } from '@ims-erp/common/money';
import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { organizations, users } from '../../../drizzle/schemas/auth.schema';
import { cashBankAccounts, cashBankTransactions, chartOfAccounts } from '../../../drizzle/schemas/finance.schema';
import { isProductionEnv } from '../../../config/providers/env';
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
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * The fund-transfer demo (M09-15). November 2026 is the open demo month
 * (`accounting-period-demo`), so both dates sit in November.
 */
const DEMO = {
	actorEmail: 'aqim.seed@example.com',
	cashCode: 'CASH',
	bankCode: 'BANK-BCA',
	/** GL counterpart of the opening cash deposit (Modal Disetor). */
	capitalGlCode: '3-1000',
	deposit: {
		date: '2026-11-02',
		amount: rupiah(20_000_000),
		reference: 'SEED-M09-15-DEPOSIT',
		description: 'Setoran modal ke kas (contoh)',
	},
	transfer: {
		date: '2026-11-03',
		amount: rupiah(5_000_000),
		reference: 'SEED-M09-15-TRANSFER',
		description: 'Setor tunai ke BCA (contoh)',
	},
} as const;

/**
 * Funds the seeded cash account and moves part of it to BCA (M09-15, A-10).
 *
 * @remarks
 * - Dev only. Runs after `seedFinance` (accounts and their GL links) and
 *   `seedAccountingPeriodDemo` (open November 2026).
 * - The seeder runs outside the DI container, so the posting chain is wired
 *   by hand over `drizzleDB`; both steps go through `CashBankService`, so
 *   the journals, the movements and the balances are the real ones.
 * - A capital deposit of Rp 20.000.000 into CASH comes first (every seeded
 *   account starts at 0), then a Rp 5.000.000 transfer CASH → BANK-BCA,
 *   leaving Rp 15.000.000 in CASH for the manual UAT transfer.
 * - Idempotent: each step is anchored on its reference number on the cash
 *   account and skipped when that movement already exists.
 */
export async function seedCashTransferDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Cash transfer demo skipped in production');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	const [actor] = await drizzleDB.select({ id: users.id }).from(users).where(eq(users.email, DEMO.actorEmail)).limit(1);
	if (!organization || !actor) {
		logger.info('Cash transfer demo skipped: the seed organization or owner is missing');
		return;
	}
	const accountId = async (code: string) => {
		const [row] = await drizzleDB
			.select({ id: cashBankAccounts.id })
			.from(cashBankAccounts)
			.where(
				and(
					eq(cashBankAccounts.organizationId, organization.id),
					eq(cashBankAccounts.code, code),
					isNull(cashBankAccounts.employeeId),
					isNull(cashBankAccounts.deletedAt),
				),
			)
			.limit(1);
		return row?.id ?? null;
	};
	const cashId = await accountId(DEMO.cashCode);
	const bankId = await accountId(DEMO.bankCode);
	const [capital] = await drizzleDB
		.select({ id: chartOfAccounts.id })
		.from(chartOfAccounts)
		.where(
			and(
				eq(chartOfAccounts.organizationId, organization.id),
				eq(chartOfAccounts.code, DEMO.capitalGlCode),
				isNull(chartOfAccounts.deletedAt),
			),
		)
		.limit(1);
	if (!cashId || !bankId || !capital) {
		logger.info('Cash transfer demo skipped: the seeded cash/bank accounts or the capital account are missing');
		return;
	}

	const exists = async (reference: string) => {
		const [row] = await drizzleDB
			.select({ id: cashBankTransactions.id })
			.from(cashBankTransactions)
			.where(
				and(
					eq(cashBankTransactions.organizationId, organization.id),
					eq(cashBankTransactions.cashBankAccountId, cashId),
					eq(cashBankTransactions.referenceNumber, reference),
					isNull(cashBankTransactions.deletedAt),
				),
			)
			.limit(1);
		return Boolean(row);
	};

	const accounts = new ChartOfAccountRepository(drizzleDB);
	const numbering = new FinanceNumberingService(new FinanceCodeNumberingRepository(drizzleDB), { requireDocumentCode: async () => 'DEV' } as never);
	const posting = new PostingService(
		drizzleDB,
		accounts,
		new JournalRepository(drizzleDB),
		new AccountingPeriodRepository(drizzleDB),
		numbering,
		new CostCenterRepository(drizzleDB),
		new PostingRuleService(new PostingRuleRepository(drizzleDB), accounts),
	);
	const service = new CashBankService(
		drizzleDB,
		new CashBankRepository(drizzleDB),
		new BankAccountLinkRepository(drizzleDB),
		posting,
		numbering,
	);
	const ctx = { organizationId: organization.id, actorUserId: actor.id };

	let inserted = 0;
	if (!(await exists(DEMO.deposit.reference))) {
		await service.postMovement(ctx, {
			cashBankAccountId: cashId,
			transactionDate: DEMO.deposit.date,
			direction: 'in',
			amount: DEMO.deposit.amount,
			description: DEMO.deposit.description,
			referenceNumber: DEMO.deposit.reference,
			counterpartAccountId: capital.id,
		});
		inserted += 1;
	}
	if (!(await exists(DEMO.transfer.reference))) {
		await service.transfer(ctx, {
			fromAccountId: cashId,
			toAccountId: bankId,
			transactionDate: DEMO.transfer.date,
			amount: DEMO.transfer.amount,
			description: DEMO.transfer.description,
			referenceNumber: DEMO.transfer.reference,
		});
		inserted += 1;
	}
	logger.info({ inserted }, 'Cash transfer demo seeded');
}
