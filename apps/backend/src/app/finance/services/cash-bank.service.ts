import type {
	TCashBankAccountSelect,
	TCashBankTransactionSelect,
} from '@drizzle/schemas/finance.schema';
import type { TPaginationResult } from '@ims-erp/common';
import type { TTx } from '@drizzle/types';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import { DRIZZLE_TOKEN } from '@di/provider';
import { fillCashFlowSummary } from '../utils/cash-flow-summary';
import { FINANCE_NUMBERING_SERVICE_TOKEN } from '../constants/di';
import type { FinanceNumberingService } from './finance-numbering.service';
import {
	BANK_ACCOUNT_LINK_REPOSITORY_TOKEN,
	CASH_BANK_REPOSITORY_TOKEN,
	POSTING_SERVICE_TOKEN,
} from '../constants/di';
import type { PostingService } from '../services/posting.service';
import {
	CashBankAccountCodeTakenError,
	CashBankAccountInactiveError,
	CashBankAccountNotFoundError,
	CashBankInsufficientFundsError,
	CashBankLinkRequiredError,
	CashBankTransferSameAccountError,
	CashBankTransferSameLedgerError,
} from '../errors/ledger.errors';
import type {
	ICashBankRepository,
	TCashBankAccountWithLink,
	TCashBankTransactionPaginationRequest,
	TCashFlowSummary,
} from '../contracts/cash-bank.repository.interface';
import type { IBankAccountLinkRepository } from '../contracts/bank-account-link.repository.interface';

export type TCashBankActionContext = {
	organizationId: string;
	actorUserId: string;
};

export type TCreateCashBankAccountInput = {
	code: string;
	name: string;
	accountType: string;
	bankName?: string | null;
	accountNumber?: string | null;
	accountHolder?: string | null;
	/** Which invoice kind prints this account; `null` = never printed. */
	invoiceUsage?: string | null;
	/** One primary per invoice usage; set on another account clears it there. */
	isPrimary?: boolean;
	/** Informasional saja (finance plan F3 Q3) — kebenaran GL tetap dari JE. */
	openingBalance?: number;
	/** Opsional saat create; WAJIB sebelum transaksi pertama (Q4). */
	glAccountId?: string | null;
};

export type TUpdateCashBankAccountInput = {
	name?: string;
	bankName?: string | null;
	accountNumber?: string | null;
	accountHolder?: string | null;
	invoiceUsage?: string | null;
	isPrimary?: boolean;
	isActive?: boolean;
	glAccountId?: string | null;
};

export type TCashBankMovementInput = {
	cashBankAccountId: string;
	transactionDate: string;
	direction: 'in' | 'out';
	amount: number;
	description?: string | null;
	referenceNumber?: string | null;
	/**
	 * The GL account debited (money out) or credited (money in) as the
	 * counterpart of the cash movement. Required on manual movements.
	 */
	counterpartAccountId: string;
	/**
	 * Journal provenance override: executed `finance.payments` (F4) pass
	 * `sourceType: 'payment'` (+ `sourceId`) so the JE points back at the
	 * payment document. Manual movements keep the default.
	 */
	sourceType?: string;
	sourceId?: string | null;
};

/** `source_type` of both movements and the journal of a fund transfer (M09-15). */
export const CASH_TRANSFER_SOURCE = 'cash_transfer';

export type TCashBankTransferInput = {
	fromAccountId: string;
	toAccountId: string;
	/** Business date (Asia/Jakarta), `YYYY-MM-DD`. */
	transactionDate: string;
	/** IDR minor units (sen), positive. */
	amount: number;
	/** Shared by both movements and the journal; defaults to `Transfer {from} → {to}`. */
	description?: string | null;
	/** E.g. the deposit slip number; shared by both movements. */
	referenceNumber?: string | null;
};

export type TCashBankTransferResult = {
	/** `source_id` of both movements and of the journal. */
	transferId: string;
	out: TCashBankTransactionSelect;
	in: TCashBankTransactionSelect;
};

/**
 * Cash/bank application service (M09 F3).
 *
 * @remarks
 * Manual cash movements post through the shared posting service: money in =
 * DR cash GL / CR counterpart; money out = DR counterpart / CR cash GL.
 * Executed `finance.payments` (F4) will call {@link postMovement} too — one
 * code path, two producers. The account's `current_balance` is maintained
 * transactionally; its `opening_balance` column is informational only (Q3)
 * so the GL stays the single source of truth.
 */
@injectable()
export class CashBankService {
	constructor(
		@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase,
		@inject(CASH_BANK_REPOSITORY_TOKEN) private readonly cashAccounts: ICashBankRepository,
		@inject(BANK_ACCOUNT_LINK_REPOSITORY_TOKEN) private readonly links: IBankAccountLinkRepository,
		@inject(POSTING_SERVICE_TOKEN) private readonly posting: PostingService,
		@inject(FINANCE_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: FinanceNumberingService,
	) {}

	/* ----------------------------- accounts ----------------------------- */

	async createAccount(
		ctx: TCashBankActionContext,
		input: TCreateCashBankAccountInput,
	): Promise<TCashBankAccountSelect> {
		const existing = await this.cashAccounts.findCashBankAccountByCode(
			ctx.organizationId,
			input.code,
		);
		if (existing) throw new CashBankAccountCodeTakenError();

		const account = await this.cashAccounts.insertCashBankAccount({
			organizationId: ctx.organizationId,
			code: input.code,
			name: input.name,
			accountType: input.accountType,
			bankName: input.bankName ?? null,
			accountNumber: input.accountNumber ?? null,
			accountHolder: input.accountHolder ?? null,
			invoiceUsage: input.invoiceUsage ?? null,
			isPrimary: input.isPrimary ?? false,
			openingBalance: input.openingBalance ?? 0,
			currentBalance: 0,
		});

		// One primary per invoice usage: a new primary displaces the old one.
		if (account.isPrimary && account.invoiceUsage) {
			await this.cashAccounts.clearPrimaryForInvoiceUsage(
				ctx.organizationId,
				account.invoiceUsage,
				account.id,
			);
		}

		if (input.glAccountId) {
			await this.links.upsertBankAccountLink({
				organizationId: ctx.organizationId,
				cashBankAccountId: account.id,
				chartOfAccountId: input.glAccountId,
				isActive: true,
			});
		}
		return account;
	}

	async listAccounts(
		organizationId: string,
	): Promise<TCashBankAccountWithLink[]> {
		return this.cashAccounts.listCashBankAccountsWithLink(organizationId);
	}

	async getAccount(
		organizationId: string,
		id: string,
	): Promise<TCashBankAccountSelect> {
		const account = await this.cashAccounts.findCashBankAccountById(organizationId, id);
		if (!account) throw new CashBankAccountNotFoundError();
		return account;
	}

	async updateAccount(
		ctx: TCashBankActionContext,
		id: string,
		patch: TUpdateCashBankAccountInput,
	): Promise<TCashBankAccountSelect> {
		const existing = await this.getAccount(ctx.organizationId, id);
		// `glAccountId` is a link-table fact, not a column of this table.
		const { glAccountId, ...columns } = patch;
		const updated = await this.cashAccounts.updateCashBankAccount(
			ctx.organizationId,
			id,
			columns,
		);
		if (!updated) throw new CashBankAccountNotFoundError();

		// One primary per invoice usage: promoting this account demotes the rest.
		if (patch.isPrimary !== undefined || patch.invoiceUsage !== undefined) {
			const usage =
				patch.invoiceUsage !== undefined ? patch.invoiceUsage : existing.invoiceUsage;
			const primary = patch.isPrimary ?? existing.isPrimary;
			if (primary && usage) {
				await this.cashAccounts.clearPrimaryForInvoiceUsage(
					ctx.organizationId,
					usage,
					id,
				);
			}
		}

		if (glAccountId !== undefined) {
			if (glAccountId === null) {
				await this.links.deactivateBankAccountLink(ctx.organizationId, id);
			} else {
				await this.links.upsertBankAccountLink({
					organizationId: ctx.organizationId,
					cashBankAccountId: id,
					chartOfAccountId: glAccountId,
					isActive: true,
				});
			}
		}
		return updated;
	}

	/* ----------------------------- movements ----------------------------- */

	/**
	 * Posts one cash/bank movement with its auto-journal, following the
	 * caller-tx contract (D9): pass a transaction to join it, or none to run
	 * in its own. Everything — cash ledger row, journal entry (via the
	 * posting service), balance update — commits or rolls back together.
	 */
	async postMovement(
		ctx: TCashBankActionContext,
		input: TCashBankMovementInput,
		outerTx?: TTx,
	): Promise<TCashBankTransactionSelect> {
		const run = async (tx: TTx): Promise<TCashBankTransactionSelect> => {
			const account = await this.cashAccounts.findCashBankAccountById(
				ctx.organizationId,
				input.cashBankAccountId,
				tx,
			);
			if (!account) throw new CashBankAccountNotFoundError();
			if (!account.isActive) throw new CashBankAccountInactiveError();

			// Q4: GL link becomes mandatory at posting time, not at create.
			const link = await this.links.findBankAccountLinkByCashAccount(
				ctx.organizationId,
				account.id,
			);
			if (!link) throw new CashBankLinkRequiredError();

			const delta = input.direction === 'in' ? input.amount : -input.amount;
			const balanceAfter = account.currentBalance + delta;
			if (balanceAfter < 0) throw new CashBankInsufficientFundsError();

			const code = await this.numbering.next('cash_bank_transaction', {
				date: new Date(`${input.transactionDate}T12:00:00+07:00`),
				tx,
			});

			// Auto-journal: the cash GL account vs the counterpart.
			// in:  DR cash / CR counterpart
			// out: DR counterpart / CR cash
			const isCashDebit = input.direction === 'in';
			await this.posting.post(tx, {
				organizationId: ctx.organizationId,
				entryDate: input.transactionDate,
				sourceModule: 'finance',
				sourceType: input.sourceType ?? 'cash_bank_transaction',
				sourceId: input.sourceId ?? null,
				idempotencyKey: `cb:${account.id}:${code}`,
				description:
					input.description ?? `${isCashDebit ? 'Cash in' : 'Cash out'} ${account.name}`,
				lines: [
					{
						accountId: link.chartOfAccountId,
						debit: isCashDebit ? input.amount : 0,
						credit: isCashDebit ? 0 : input.amount,
					},
					{
						accountId: input.counterpartAccountId,
						debit: isCashDebit ? 0 : input.amount,
						credit: isCashDebit ? input.amount : 0,
					},
				],
			});

			const movement = await this.cashAccounts.insertCashBankTransaction(
				{
					organizationId: ctx.organizationId,
					code,
					cashBankAccountId: account.id,
					transactionDate: input.transactionDate,
					direction: input.direction,
					amount: input.amount,
					description: input.description ?? null,
					referenceNumber: input.referenceNumber ?? null,
					status: 'posted',
					balanceAfter,
					postedBy: ctx.actorUserId,
					postedAt: new Date(),
				},
				tx,
			);

			await this.cashAccounts.updateCashBankAccount(
				ctx.organizationId,
				account.id,
				{ currentBalance: balanceAfter },
				tx,
			);
			return movement;
		};
		return outerTx ? run(outerTx) : this.database.transaction(run);
	}

	/**
	 * Moves funds from one treasury account to another (M09-15, KF-K1):
	 * cash deposit to the bank, cash withdrawal, petty-cash top-up.
	 *
	 * @remarks
	 * One transaction writes one journal (DR destination GL / CR source GL)
	 * and two movements, an `out` on the source and an `in` on the
	 * destination, both carrying `source_type = 'cash_transfer'` and the same
	 * `source_id` (the transfer id) so reconciliation of either account sees
	 * its leg and the pair can be found again. Both account rows are locked
	 * before the balances are read. Refused when the accounts are the same,
	 * share one GL account, lack a GL link, are inactive, or the source
	 * balance does not cover the amount.
	 */
	async transfer(
		ctx: TCashBankActionContext,
		input: TCashBankTransferInput,
	): Promise<TCashBankTransferResult> {
		if (input.fromAccountId === input.toAccountId) {
			throw new CashBankTransferSameAccountError();
		}
		return this.database.transaction(async (tx) => {
			const locked = await this.cashAccounts.lockCashBankAccounts(
				ctx.organizationId,
				[input.fromAccountId, input.toAccountId],
				tx,
			);
			const from = locked.find((row) => row.id === input.fromAccountId);
			const to = locked.find((row) => row.id === input.toAccountId);
			if (!from || !to) throw new CashBankAccountNotFoundError();
			if (!from.isActive || !to.isActive) throw new CashBankAccountInactiveError();

			const fromLink = await this.links.findBankAccountLinkByCashAccount(
				ctx.organizationId,
				from.id,
			);
			const toLink = await this.links.findBankAccountLinkByCashAccount(
				ctx.organizationId,
				to.id,
			);
			if (!fromLink || !toLink) throw new CashBankLinkRequiredError();
			if (fromLink.chartOfAccountId === toLink.chartOfAccountId) {
				throw new CashBankTransferSameLedgerError();
			}

			const fromBalance = from.currentBalance - input.amount;
			if (fromBalance < 0) throw new CashBankInsufficientFundsError();
			const toBalance = to.currentBalance + input.amount;

			const transferId = crypto.randomUUID();
			const description =
				input.description?.trim() || `Transfer ${from.code} → ${to.code}`;
			const referenceNumber = input.referenceNumber?.trim() || null;
			const date = new Date(`${input.transactionDate}T12:00:00+07:00`);
			const outCode = await this.numbering.next('cash_bank_transaction', { date, tx });
			const inCode = await this.numbering.next('cash_bank_transaction', { date, tx });

			await this.posting.post(tx, {
				organizationId: ctx.organizationId,
				entryDate: input.transactionDate,
				sourceModule: 'finance',
				sourceType: CASH_TRANSFER_SOURCE,
				sourceId: transferId,
				idempotencyKey: `cbt:${transferId}`,
				description,
				lines: [
					{ accountId: toLink.chartOfAccountId, debit: input.amount, credit: 0 },
					{ accountId: fromLink.chartOfAccountId, debit: 0, credit: input.amount },
				],
			});

			const postedAt = new Date();
			const leg = (
				account: TCashBankAccountSelect,
				code: string,
				direction: 'in' | 'out',
				balanceAfter: number,
			) =>
				this.cashAccounts.insertCashBankTransaction(
					{
						organizationId: ctx.organizationId,
						code,
						cashBankAccountId: account.id,
						transactionDate: input.transactionDate,
						direction,
						amount: input.amount,
						description,
						referenceNumber,
						status: 'posted',
						balanceAfter,
						postedBy: ctx.actorUserId,
						postedAt,
						sourceType: CASH_TRANSFER_SOURCE,
						sourceId: transferId,
					},
					tx,
				);
			const outMovement = await leg(from, outCode, 'out', fromBalance);
			const inMovement = await leg(to, inCode, 'in', toBalance);

			await this.cashAccounts.updateCashBankAccount(
				ctx.organizationId,
				from.id,
				{ currentBalance: fromBalance },
				tx,
			);
			await this.cashAccounts.updateCashBankAccount(
				ctx.organizationId,
				to.id,
				{ currentBalance: toBalance },
				tx,
			);
			return { transferId, out: outMovement, in: inMovement };
		});
	}

	/**
	 * Cash in/out over a window for the dashboard (M01, ERP-0113): posted
	 * movements of every cash/bank account of the tenant, zero-filled per period.
	 */
	async summary(
		organizationId: string,
		range: { from: string; to: string; groupBy: 'month' | 'day' },
	): Promise<TCashFlowSummary> {
		const rows = await this.cashAccounts.summarizeTransactions(organizationId, range);
		return fillCashFlowSummary(range, rows);
	}

	/** Fetches one page of cash/bank movements, optionally of one account. */
	async listMovements(
		request: TCashBankTransactionPaginationRequest,
	): Promise<TPaginationResult<TCashBankTransactionSelect>> {
		return this.cashAccounts.paginateTransactions(request);
	}
}
