import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import type { TTx } from '../../../drizzle/types';
import { organizations, users } from '../../../drizzle/schemas/auth.schema';
import { cashBankAccounts } from '../../../drizzle/schemas/finance.schema';
import {
	agreements,
	fundTransactions,
	investors,
	loanInstallments,
	profitSharingSettings,
} from '../../../drizzle/schemas/investor.schema';
import { projects } from '../../../drizzle/schemas/project.schema';
import { isProductionEnv } from '../../../config/providers/env';
import { AccountingPeriodRepository } from '../../../src/app/finance/repositories/accounting-period.repository';
import { BankAccountLinkRepository } from '../../../src/app/finance/repositories/bank-account-link.repository';
import { CashBankRepository } from '../../../src/app/finance/repositories/cash-bank.repository';
import { ChartOfAccountRepository } from '../../../src/app/finance/repositories/chart-of-account.repository';
import { FinanceCodeNumberingRepository } from '../../../src/app/finance/repositories/code-numbering.repository';
import { CostCenterRepository } from '../../../src/app/finance/repositories/cost-center.repository';
import { JournalRepository } from '../../../src/app/finance/repositories/journal.repository';
import { PostingRuleRepository } from '../../../src/app/finance/repositories/posting-rule.repository';
import { CashBankService, cashBankJournalKey } from '../../../src/app/finance/services/cash-bank.service';
import { FinanceNumberingService } from '../../../src/app/finance/services/finance-numbering.service';
import { PostingRuleService } from '../../../src/app/finance/services/posting-rule.service';
import { PostingService } from '../../../src/app/finance/services/posting.service';
import { buildFlatLoanSchedule } from '../../../src/app/investor/utils/loan-schedule';
import { INVESTOR_DEMO, type TDemoFund } from './investor-demo.data';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';
import { DEMO_PROJECT_CODE } from './project-demo.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** `source_type` the investor movements carry on the cash/bank row and the journal. */
const FUND_SOURCE_TYPE = 'investor_fund_transaction';

/** The posting event and role of a received deposit, per agreement kind. */
const RECEIVED_POSTING = {
	capital: { eventType: 'investor.capital_received', role: 'investor_capital' },
	loan: { eventType: 'investor.loan_received', role: 'investor_loan_payable' },
	project_fund: { eventType: 'investor.project_fund_received', role: 'investor_project_fund' },
} as const;

/**
 * Investor demo (M11-4, A-10, IV-7): two investors with their capital, one
 * loan with its flat schedule, one project fund, two portal requests waiting
 * for the owner, and the profit-sharing settings.
 *
 * @remarks
 * - Dev only. Runs after `seedChartOfAccounts` (2-2200, 2-2300, 5-1600,
 *   8-4000 and the investor posting rules), `seedFinance` (BANK-BCA and its
 *   GL link), `seedAccountingPeriodDemo` (open November 2026) and
 *   `seedDemoProject` (PRJ-DEMO-001).
 * - A received deposit goes through `CashBankService.postMovement`, so the
 *   cash movement, its journal (Dr BANK-BCA / Cr the role's account) and the
 *   balance are the real ones; the fund row stores the cash/bank account
 *   and the journal id. The investor service (M11-5) will use the same
 *   finance contract.
 * - The investor tables are company-wide (no organization_id, G16); the
 *   finance side still needs the seed organization.
 * - Idempotent: every row is anchored on its seed code (or on
 *   `effective_from` for the settings and `(agreement, sequence)` for the
 *   installments) and skipped when it exists; a deposit and its movement are
 *   written in one transaction.
 */
export async function seedInvestorDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Investor demo skipped in production');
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
		.where(eq(users.email, INVESTOR_DEMO.actorEmail))
		.limit(1);
	if (!organization || !actor) {
		logger.info('Investor demo skipped: the seed organization or owner is missing');
		return;
	}
	const [bank] = await drizzleDB
		.select({ id: cashBankAccounts.id })
		.from(cashBankAccounts)
		.where(
			and(
				eq(cashBankAccounts.organizationId, organization.id),
				eq(cashBankAccounts.code, INVESTOR_DEMO.bankCode),
				isNull(cashBankAccounts.employeeId),
				isNull(cashBankAccounts.deletedAt),
			),
		)
		.limit(1);
	if (!bank) {
		logger.info({ code: INVESTOR_DEMO.bankCode }, 'Investor demo skipped: the seeded bank account is missing');
		return;
	}
	const [project] = await drizzleDB
		.select({ id: projects.id })
		.from(projects)
		.where(and(eq(projects.code, DEMO_PROJECT_CODE), isNull(projects.deletedAt)))
		.limit(1);

	const accounts = new ChartOfAccountRepository(drizzleDB);
	const rules = new PostingRuleService(new PostingRuleRepository(drizzleDB), accounts);
	const numbering = new FinanceNumberingService(new FinanceCodeNumberingRepository(drizzleDB), {
		requireDocumentCode: async () => 'DEV',
	} as never);
	const journals = new JournalRepository(drizzleDB);
	const posting = new PostingService(
		drizzleDB,
		accounts,
		journals,
		new AccountingPeriodRepository(drizzleDB),
		numbering,
		new CostCenterRepository(drizzleDB),
		rules,
	);
	const cashBank = new CashBankService(
		drizzleDB,
		new CashBankRepository(drizzleDB),
		new BankAccountLinkRepository(drizzleDB),
		posting,
		numbering,
	);
	const ctx = { organizationId: organization.id, actorUserId: actor.id };
	const counts = { investors: 0, agreements: 0, funds: 0, installments: 0, settings: 0 };

	/** Inserts a fund row; a received one posts its movement + journal in the same transaction. */
	const seedFund = async (
		fund: TDemoFund,
		investorId: string,
		agreementId: string,
		kind: keyof typeof RECEIVED_POSTING,
	): Promise<void> => {
		const [existing] = await drizzleDB
			.select({ id: fundTransactions.id })
			.from(fundTransactions)
			.where(and(eq(fundTransactions.code, fund.code), isNull(fundTransactions.deletedAt)))
			.limit(1);
		if (existing) return;
		await drizzleDB.transaction(async (tx: TTx) => {
			const now = new Date();
			const received = fund.status === 'received';
			const [row] = await tx
				.insert(fundTransactions)
				.values({
					code: fund.code,
					investorId,
					agreementId,
					direction: fund.direction,
					source: fund.source,
					amount: fund.amount,
					status: fund.status,
					transferDate: fund.transferDate ?? fund.effectiveDate ?? null,
					effectiveDate: received ? (fund.effectiveDate ?? null) : null,
					note: fund.note,
					requestedBy: actor.id,
					decidedBy: received ? actor.id : null,
					decidedAt: received ? now : null,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: fundTransactions.id });
			if (!received) return;
			const { eventType, role } = RECEIVED_POSTING[kind];
			const counterpartAccountId = await rules.resolveAccountId(
				organization.id,
				{ eventType, role, discriminatorType: null, discriminatorValue: null },
				tx,
			);
			const movement = await cashBank.postMovement(
				ctx,
				{
					cashBankAccountId: bank.id,
					transactionDate: fund.effectiveDate!,
					direction: 'in',
					amount: fund.amount,
					description: fund.note,
					referenceNumber: fund.code,
					counterpartAccountId,
					sourceType: FUND_SOURCE_TYPE,
					sourceId: row!.id,
				},
				tx,
			);
			const journal = await journals.findPostedEntryByIdempotencyKey(
				organization.id,
				cashBankJournalKey(bank.id, movement.code),
				tx,
			);
			await tx
				.update(fundTransactions)
				.set({ cashBankAccountId: bank.id, journalEntryId: journal?.id ?? null, updatedAt: new Date() })
				.where(eq(fundTransactions.id, row!.id));
		});
		counts.funds += 1;
	};

	/** Finds or inserts an agreement by its seed code. */
	const seedAgreement = async (values: typeof agreements.$inferInsert): Promise<string> => {
		const [existing] = await drizzleDB
			.select({ id: agreements.id })
			.from(agreements)
			.where(and(eq(agreements.code, values.code), isNull(agreements.deletedAt)))
			.limit(1);
		if (existing) return existing.id;
		const [row] = await drizzleDB.insert(agreements).values(values).returning({ id: agreements.id });
		counts.agreements += 1;
		return row!.id;
	};

	for (const demo of INVESTOR_DEMO.investors) {
		const now = new Date();
		const [existingInvestor] = await drizzleDB
			.select({ id: investors.id })
			.from(investors)
			.where(and(eq(investors.code, demo.code), isNull(investors.deletedAt)))
			.limit(1);
		let investorId = existingInvestor?.id;
		if (!investorId) {
			const [row] = await drizzleDB
				.insert(investors)
				.values({
					code: demo.code,
					name: demo.name,
					email: demo.email,
					phone: demo.phone,
					taxId: demo.taxId,
					address: demo.address,
					bankName: demo.bankName,
					bankAccountNumber: demo.bankAccountNumber,
					bankAccountHolder: demo.bankAccountHolder,
					status: 'active',
					createdBy: actor.id,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: investors.id });
			investorId = row!.id;
			counts.investors += 1;
		}

		const capitalId = await seedAgreement({
			code: demo.capital.agreementCode,
			investorId,
			kind: 'capital',
			status: 'active',
			signedOn: demo.capital.startsOn,
			startsOn: demo.capital.startsOn,
			approvedBy: actor.id,
			approvedAt: now,
			createdBy: actor.id,
			createdAt: now,
			updatedAt: now,
		});
		for (const fund of demo.capital.funds) {
			await seedFund(fund, investorId, capitalId, 'capital');
		}

		if (demo.loan) {
			const loan = demo.loan;
			const schedule = buildFlatLoanSchedule({
				principalAmount: loan.principalAmount,
				returnType: loan.returnType,
				returnRateBps: loan.returnRateBps,
				installmentCount: loan.installmentCount,
				firstDueDate: loan.firstDueDate,
			});
			const loanId = await seedAgreement({
				code: loan.agreementCode,
				investorId,
				kind: 'loan',
				status: 'active',
				signedOn: loan.signedOn,
				startsOn: loan.signedOn,
				endsOn: schedule[schedule.length - 1]!.dueDate,
				principalAmount: loan.principalAmount,
				returnType: loan.returnType,
				returnRateBps: loan.returnRateBps,
				installmentCount: loan.installmentCount,
				firstDueDate: loan.firstDueDate,
				approvedBy: actor.id,
				approvedAt: now,
				createdBy: actor.id,
				createdAt: now,
				updatedAt: now,
			});
			await seedFund(loan.disbursement, investorId, loanId, 'loan');
			for (const installment of schedule) {
				const [existing] = await drizzleDB
					.select({ id: loanInstallments.id })
					.from(loanInstallments)
					.where(
						and(
							eq(loanInstallments.agreementId, loanId),
							eq(loanInstallments.sequence, installment.sequence),
							isNull(loanInstallments.deletedAt),
						),
					)
					.limit(1);
				if (existing) continue;
				await drizzleDB.insert(loanInstallments).values({
					agreementId: loanId,
					...installment,
					status: 'scheduled',
					createdAt: now,
					updatedAt: now,
				});
				counts.installments += 1;
			}
		}

		if (demo.projectFund) {
			if (!project) {
				logger.info({ code: DEMO_PROJECT_CODE }, 'Investor project fund skipped: the demo project is missing');
			} else {
				const fund = demo.projectFund;
				const projectFundId = await seedAgreement({
					code: fund.agreementCode,
					investorId,
					kind: 'project_fund',
					status: 'active',
					signedOn: fund.signedOn,
					startsOn: fund.signedOn,
					projectId: project.id,
					committedAmount: fund.committedAmount,
					marginShareBps: fund.marginShareBps,
					approvedBy: actor.id,
					approvedAt: now,
					createdBy: actor.id,
					createdAt: now,
					updatedAt: now,
				});
				await seedFund(fund.deposit, investorId, projectFundId, 'project_fund');
			}
		}
	}

	const settings = INVESTOR_DEMO.settings;
	const [existingSettings] = await drizzleDB
		.select({ id: profitSharingSettings.id })
		.from(profitSharingSettings)
		.where(
			and(eq(profitSharingSettings.effectiveFrom, settings.effectiveFrom), isNull(profitSharingSettings.deletedAt)),
		)
		.limit(1);
	if (!existingSettings) {
		const now = new Date();
		await drizzleDB.insert(profitSharingSettings).values({
			effectiveFrom: settings.effectiveFrom,
			frequency: settings.frequency,
			investorShareBps: settings.investorShareBps,
			reserveBps: settings.reserveBps,
			minCashBalance: settings.minCashBalance,
			note: settings.note,
			createdBy: actor.id,
			createdAt: now,
			updatedAt: now,
		});
		counts.settings += 1;
	}

	logger.info(counts, 'Investor demo seeded');
}
