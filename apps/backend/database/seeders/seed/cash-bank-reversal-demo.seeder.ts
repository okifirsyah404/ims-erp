import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { rupiah } from '@ims-erp/common/money';
import { drizzleDB } from '../../../drizzle/db';
import { organizations, users } from '../../../drizzle/schemas/auth.schema';
import {
	cashBankAccounts,
	cashBankTransactions,
	chartOfAccounts,
} from '../../../drizzle/schemas/finance.schema';
import { isProductionEnv } from '../../../config/providers/env';
import { AuditRepository } from '../../../src/app/audit/repositories/audit.repository';
import { AuditService } from '../../../src/app/audit/services/audit.service';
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
import { AuditWriter } from '../../../src/shared/audit';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * Two manual petty-cash movements for the M09-16 walk-through. The
 * reference number is the idempotency anchor. November 2026 is the open
 * demo month (`accounting-period-demo`).
 */
const DEMO = {
	cashAccountCode: 'CASH',
	actorEmail: 'aqim.seed@example.com',
	movements: [
		{
			referenceNumber: 'SEED-M0916-01',
			transactionDate: '2026-11-05',
			direction: 'in',
			amount: rupiah(5_000_000),
			description: 'Isi kas kecil dari setoran pemilik',
			counterpartCode: '3-1000',
			reverseWith: null,
		},
		{
			referenceNumber: 'SEED-M0916-02',
			transactionDate: '2026-11-06',
			direction: 'out',
			amount: rupiah(3_500_000),
			description: 'Beli ATK (nominal salah ketik)',
			counterpartCode: '6-2300',
			reverseWith: 'Nominal salah ketik: seharusnya Rp350.000, bukan Rp3.500.000',
		},
	],
} as const;

/**
 * One posted and one cancelled manual petty-cash movement (M09-16, A-10).
 *
 * @remarks
 * - Dev only. Runs after `seedFinance` (the CASH account and its GL link),
 *   `seedChartOfAccounts` and `seedAccountingPeriodDemo` (open November).
 * - The seeder runs outside the DI container, so the cash/bank chain is
 *   wired by hand over `drizzleDB`; both movements and the cancellation go
 *   through {@link CashBankService}, so the journals, the account balance
 *   and the audit row match what the screen produces.
 * - Idempotent: a movement whose reference number already exists is not
 *   posted again, and an already-cancelled one is not cancelled again.
 */
export async function seedCashBankReversalDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Cash/bank reversal demo skipped in production');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	const [actor] = await drizzleDB
		.select({ id: users.id })
		.from(users)
		.where(eq(users.email, DEMO.actorEmail))
		.limit(1);
	if (!organization || !actor) {
		logger.info('Cash/bank reversal demo skipped: the seed organization or owner is missing');
		return;
	}
	const [cashAccount] = await drizzleDB
		.select({ id: cashBankAccounts.id })
		.from(cashBankAccounts)
		.where(
			and(
				eq(cashBankAccounts.organizationId, organization.id),
				eq(cashBankAccounts.code, DEMO.cashAccountCode),
				isNull(cashBankAccounts.deletedAt),
			),
		)
		.limit(1);
	if (!cashAccount) {
		logger.info('Cash/bank reversal demo skipped: the CASH account is missing');
		return;
	}
	const glRows = await drizzleDB
		.select({ id: chartOfAccounts.id, code: chartOfAccounts.code })
		.from(chartOfAccounts)
		.where(and(eq(chartOfAccounts.organizationId, organization.id), isNull(chartOfAccounts.deletedAt)));
	const glIdByCode = new Map(glRows.map((row) => [row.code, row.id]));

	const accounts = new ChartOfAccountRepository(drizzleDB);
	const numbering = new FinanceNumberingService(
		new FinanceCodeNumberingRepository(drizzleDB),
		{ requireDocumentCode: async () => 'DEV' } as never,
	);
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
		new JournalRepository(drizzleDB),
		new AuditWriter(new AuditService(new AuditRepository(drizzleDB))),
	);
	const ctx = { organizationId: organization.id, actorUserId: actor.id };

	let posted = 0;
	let reversed = 0;
	for (const demo of DEMO.movements) {
		const counterpartAccountId = glIdByCode.get(demo.counterpartCode);
		if (!counterpartAccountId) {
			logger.info({ code: demo.counterpartCode }, 'Cash/bank reversal demo skipped: GL account missing');
			return;
		}
		let [movement] = await drizzleDB
			.select({ id: cashBankTransactions.id, status: cashBankTransactions.status })
			.from(cashBankTransactions)
			.where(
				and(
					eq(cashBankTransactions.organizationId, organization.id),
					eq(cashBankTransactions.cashBankAccountId, cashAccount.id),
					eq(cashBankTransactions.referenceNumber, demo.referenceNumber),
					isNull(cashBankTransactions.deletedAt),
				),
			)
			.limit(1);
		if (!movement) {
			movement = await service.postMovement(ctx, {
				cashBankAccountId: cashAccount.id,
				transactionDate: demo.transactionDate,
				direction: demo.direction,
				amount: demo.amount,
				description: demo.description,
				referenceNumber: demo.referenceNumber,
				counterpartAccountId,
			});
			posted += 1;
		}
		if (demo.reverseWith && movement.status === 'posted') {
			await service.reverse(ctx, movement.id, { reason: demo.reverseWith });
			reversed += 1;
		}
	}
	logger.info({ posted, reversed }, 'Cash/bank reversal demo seeded');
}
