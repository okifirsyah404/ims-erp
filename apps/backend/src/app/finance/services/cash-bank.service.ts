import type {
	TCashBankAccountSelect,
	TCashBankTransactionSelect,
} from '@drizzle/schemas/finance.schema';
import type { TPaginationResult } from '@ims-erp/common';
import type { TTx } from '@drizzle/types';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import { DRIZZLE_TOKEN } from '@di/provider';
import type { AuditWriter } from '@shared/audit';
import { fillCashFlowSummary } from '../utils/cash-flow-summary';
import { FINANCE_NUMBERING_SERVICE_TOKEN } from '../constants/di';
import type { FinanceNumberingService } from './finance-numbering.service';
import {
	BANK_ACCOUNT_LINK_REPOSITORY_TOKEN,
	CASH_BANK_REPOSITORY_TOKEN,
	FINANCE_AUDIT_WRITER_TOKEN,
	JOURNAL_REPOSITORY_TOKEN,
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
	CashBankReversalReasonRequiredError,
	CashBankReverseFromSourceError,
	CashBankTransactionAlreadyReversedError,
	CashBankTransactionNotFoundError,
	CashBankTransactionNotPostedError,
	CashBankTransactionReconciledError,
	JournalEntryNotFoundError,
} from '../errors/ledger.errors';
import type {
	ICashBankRepository,
	TCashBankAccountWithLink,
	TCashBankTransactionPaginationRequest,
	TCashFlowSummary,
} from '../contracts/cash-bank.repository.interface';
import type { IBankAccountLinkRepository } from '../contracts/bank-account-link.repository.interface';
import type { IJournalRepository } from '../contracts/journal.repository.interface';

/**
 * `source_type` of a manual movement, on the movement row and on its journal.
 * Every other source type belongs to a document that cancels it (M09-16).
 */
export const CASH_BANK_MANUAL_SOURCE = 'cash_bank_transaction';

/** Shortest accepted cancellation reason, after trimming (M09-16). */
export const CASH_BANK_REVERSAL_REASON_MIN_LENGTH = 10;
/** Longest accepted cancellation reason (M09-16). */
export const CASH_BANK_REVERSAL_REASON_MAX_LENGTH = 500;

/**
 * Idempotency key of the journal a movement posts. Also how a movement
 * finds its journal again, and how the journal screen recognises a
 * cash/bank journal it must not reverse on its own.
 */
export const cashBankJournalKey = (cashBankAccountId: string, code: string) =>
	`cb:${cashBankAccountId}:${code}`;
/** Idempotency key of the one journal of a fund transfer (M09-15). */
export const cashTransferJournalKey = (transferId: string) => `cbt:${transferId}`;
/**
 * Prefixes of every journal owned by a cash/bank movement: a single
 * movement (`cb:`) or a fund transfer (`cbt:`). The journal screen refuses
 * to reverse these on its own (M09-16).
 */
export const CASH_BANK_JOURNAL_KEY_PREFIXES = ['cb:', 'cbt:'] as const;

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
		/** M09-16: finds the journal a movement posted, to reverse it. */
		@inject(JOURNAL_REPOSITORY_TOKEN)
		private readonly journal?: Pick<IJournalRepository, 'findPostedEntryByIdempotencyKey'>,
		/** M09-16: the cancellation and its audit row share one transaction. */
		@inject(FINANCE_AUDIT_WRITER_TOKEN) private readonly audit?: AuditWriter,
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
			const sourceType = input.sourceType ?? CASH_BANK_MANUAL_SOURCE;
			const sourceId = input.sourceId ?? null;
			await this.posting.post(tx, {
				organizationId: ctx.organizationId,
				entryDate: input.transactionDate,
				sourceModule: 'finance',
				sourceType,
				sourceId,
				idempotencyKey: cashBankJournalKey(account.id, code),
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
					// M09-16: the row itself says which document produced it.
					sourceType,
					sourceId,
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
				idempotencyKey: cashTransferJournalKey(transferId),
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
	 * Cancels a wrong movement made in Cash & Bank (M09-16, KF-K2): a manual
	 * movement, or a fund transfer (M09-15) as one pair.
	 *
	 * @remarks
	 * One transaction: the journal gets a mirrored entry through
	 * {@link PostingService.reverse} (which applies the period rules and
	 * refuses a second reversal), the row (both legs of a transfer) flips to
	 * `reversed` with the reason, the balances are restored and one audit row
	 * is written. No counter-movement row is added: balances and the
	 * cash-flow summary count `posted` rows only, so the flip alone takes the
	 * movement out. The account rows are locked before their balances are
	 * read.
	 *
	 * Refused when the movement came from another document (that document
	 * cancels it), is matched in a bank reconciliation, sits on an inactive
	 * account, or would leave an account balance negative.
	 */
	async reverse(
		ctx: TCashBankActionContext,
		id: string,
		input: { reason: string },
	): Promise<TCashBankTransactionSelect> {
		return this.database.transaction((tx) => this.reverseInTx(ctx, id, input.reason, tx));
	}

	/**
	 * {@link reverse} inside the caller's transaction. `fromSource` lets the
	 * document that produced the movement cancel it (M10-11: a tax payment
	 * cancelled from the tax recap, `source_type = 'tax_payment'`); without it
	 * only manual movements and fund transfers are accepted.
	 */
	async reverseInTx(
		ctx: TCashBankActionContext,
		id: string,
		rawReason: string,
		tx: TTx,
		fromSource?: string,
	): Promise<TCashBankTransactionSelect> {
		const reason = rawReason.trim();
		if (
			reason.length < CASH_BANK_REVERSAL_REASON_MIN_LENGTH ||
			reason.length > CASH_BANK_REVERSAL_REASON_MAX_LENGTH
		) {
			throw new CashBankReversalReasonRequiredError();
		}
		const { journal, audit } = this;
		if (!journal || !audit) {
			// A cancellation must never happen unaudited; this is a wiring defect.
			throw new Error('Cash/bank reversal dependencies are not registered');
		}

		const movement = await this.cashAccounts.findCashBankTransactionById(
			ctx.organizationId,
			id,
			tx,
		);
		if (!movement) throw new CashBankTransactionNotFoundError();
		if (movement.status === 'reversed') throw new CashBankTransactionAlreadyReversedError();
		if (movement.status !== 'posted') throw new CashBankTransactionNotPostedError();

		const isTransfer = movement.sourceType === CASH_TRANSFER_SOURCE;
		const isOwnSource = fromSource !== undefined && movement.sourceType === fromSource;
		// Rows written before M09-16 carry no source; their journal decides below.
		if (
			movement.sourceType &&
			movement.sourceType !== CASH_BANK_MANUAL_SOURCE &&
			!isTransfer &&
			!isOwnSource
		) {
			throw new CashBankReverseFromSourceError();
		}

		// The movements cancelled together: the row itself, or both legs.
		const legs = isTransfer
			? await this.transferLegs(ctx.organizationId, movement, tx)
			: [movement];
		const journalKey = isTransfer
			? cashTransferJournalKey(movement.sourceId!)
			: cashBankJournalKey(movement.cashBankAccountId, movement.code);

		const accounts = await this.cashAccounts.lockCashBankAccounts(
			ctx.organizationId,
			[...new Set(legs.map((leg) => leg.cashBankAccountId))],
			tx,
		);
		const balances = new Map(accounts.map((account) => [account.id, account]));
		for (const leg of legs) {
			const account = balances.get(leg.cashBankAccountId);
			if (!account) throw new CashBankAccountNotFoundError();
			if (!account.isActive) throw new CashBankAccountInactiveError();
		}

		const entry = await journal.findPostedEntryByIdempotencyKey(
			ctx.organizationId,
			journalKey,
			tx,
		);
		if (!entry) throw new JournalEntryNotFoundError();
		const expectedSource = isTransfer ? CASH_TRANSFER_SOURCE : isOwnSource ? fromSource : CASH_BANK_MANUAL_SOURCE;
		if (entry.sourceType !== expectedSource) {
			throw new CashBankReverseFromSourceError();
		}

		for (const leg of legs) {
			if (await this.cashAccounts.isCashBankTransactionMatched(ctx.organizationId, leg.id, tx)) {
				throw new CashBankTransactionReconciledError();
			}
		}

		// Undo each leg: an `in` leaves its account, an `out` comes back.
		const balanceAfter = new Map<string, number>();
		for (const leg of legs) {
			const current =
				balanceAfter.get(leg.cashBankAccountId) ??
				balances.get(leg.cashBankAccountId)!.currentBalance;
			balanceAfter.set(
				leg.cashBankAccountId,
				current + (leg.direction === 'in' ? -leg.amount : leg.amount),
			);
		}
		if ([...balanceAfter.values()].some((balance) => balance < 0)) {
			throw new CashBankInsufficientFundsError();
		}

		const reversal = await this.posting.reverse(
			tx,
			ctx.organizationId,
			entry.id,
			ctx.actorUserId,
			{ description: `Cancel ${legs.map((leg) => leg.code).join(' + ')}: ${reason}`.slice(0, 500) },
		);

		const reversedAt = new Date();
		let reversedRow: TCashBankTransactionSelect | null = null;
		for (const leg of legs) {
			const reversed = await this.cashAccounts.markCashBankTransactionReversed(
				ctx.organizationId,
				leg.id,
				{ reason, reversedBy: ctx.actorUserId, reversedAt },
				tx,
			);
			if (!reversed) throw new CashBankTransactionAlreadyReversedError();
			if (leg.id === id) reversedRow = reversed;
		}

		for (const [accountId, currentBalance] of balanceAfter) {
			await this.cashAccounts.updateCashBankAccount(
				ctx.organizationId,
				accountId,
				{ currentBalance },
				tx,
			);
		}

		await audit.recordInTx(
			{
				actor: { userId: ctx.actorUserId },
				action: 'cash_bank_transaction.reversed',
				targetType: 'cash_bank_transaction',
				targetId: id,
				organizationId: ctx.organizationId,
				meta: {
					code: movement.code,
					cashBankAccountId: movement.cashBankAccountId,
					direction: movement.direction,
					amount: movement.amount,
					reason,
					...(isOwnSource ? { sourceType: movement.sourceType, sourceId: movement.sourceId } : {}),
					...(isTransfer
						? {
								transferId: movement.sourceId,
								legs: legs.map((leg) => ({
									id: leg.id,
									code: leg.code,
									cashBankAccountId: leg.cashBankAccountId,
									direction: leg.direction,
								})),
							}
						: {}),
					reversalEntryId: reversal.entry.id,
					reversalDate: reversal.entry.entryDate,
					balanceAfter: Object.fromEntries(balanceAfter),
				},
			},
			tx,
		);
		return reversedRow!;
	}

	/**
	 * Both legs of the fund transfer `movement` belongs to (M09-16 Q19).
	 * Either leg already reversed means the pair was cancelled.
	 */
	private async transferLegs(
		organizationId: string,
		movement: TCashBankTransactionSelect,
		tx: TTx,
	): Promise<TCashBankTransactionSelect[]> {
		if (!movement.sourceId) throw new JournalEntryNotFoundError();
		const legs = await this.cashAccounts.listCashBankTransactionsBySource(
			organizationId,
			CASH_TRANSFER_SOURCE,
			movement.sourceId,
			tx,
		);
		if (legs.length !== 2) throw new JournalEntryNotFoundError();
		if (legs.some((leg) => leg.status === 'reversed')) {
			throw new CashBankTransactionAlreadyReversedError();
		}
		if (legs.some((leg) => leg.status !== 'posted')) {
			throw new CashBankTransactionNotPostedError();
		}
		return legs;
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
