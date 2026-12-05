import type { TTx } from '@drizzle/types';
import type { TCashBankAccountSelect, TCashBankTransactionSelect } from '@drizzle/schemas/finance.schema';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';

/** Page settings, tenant and the optional cash-account filter of the movement listing. */
export type TCashBankTransactionPaginationRequest = TPaginationRequest & {
	organizationId: string;
	/** Narrows the movements to one account; omit for all of the tenant's. */
	cashBankAccountId?: string;
	sort?: 'code' | 'transactionDate' | 'direction' | 'amount' | 'status' | 'createdAt';
	order?: 'asc' | 'desc';
};

/** One period of the cash in/out aggregate (M01 dashboard, ERP-0113). */
export type TCashFlowSummaryBucket = {
	/** `YYYY-MM` for month buckets, `YYYY-MM-DD` for day buckets. */
	period: string;
	/** Posted inflows, IDR minor units. */
	totalIn: number;
	/** Posted outflows, IDR minor units (positive). */
	totalOut: number;
};

/** A cash/bank account plus its GL link (`null` when never linked). */
export type TCashBankAccountWithLink = TCashBankAccountSelect & {
	glAccountId: string | null;
};

/** Cash in/out over a window: zero-filled buckets plus their totals. */
export type TCashFlowSummary = {
	from: string;
	to: string;
	groupBy: 'month' | 'day';
	totalIn: number;
	totalOut: number;
	/** `totalIn - totalOut`. */
	net: number;
	buckets: TCashFlowSummaryBucket[];
};

export interface ICashBankRepository {
	findCashBankAccountByCode(
		organizationId: string,
		code: string,
		tx?: TTx,
	): Promise<TCashBankAccountSelect | null>;
	findCashBankAccountById(
		organizationId: string,
		id: string,
		tx?: TTx,
	): Promise<TCashBankAccountSelect | null>;
	/**
	 * Reads and row-locks (`FOR UPDATE`) the tenant's live treasury accounts
	 * with these ids, in id order so two concurrent transfers over the same
	 * pair lock in the same sequence (M09-15). Must run inside `tx`.
	 */
	lockCashBankAccounts(
		organizationId: string,
		ids: string[],
		tx: TTx,
	): Promise<TCashBankAccountSelect[]>;
	listCashBankAccounts(organizationId: string): Promise<TCashBankAccountSelect[]>;
	/** The same list, each row carrying its active GL link (left join). */
	listCashBankAccountsWithLink(
		organizationId: string,
	): Promise<TCashBankAccountWithLink[]>;
	insertCashBankAccount(
		row: {
			organizationId: string;
			code: string;
			name: string;
			accountType: string;
			bankName: string | null;
			accountNumber: string | null;
			accountHolder: string | null;
			invoiceUsage: string | null;
			isPrimary: boolean;
			openingBalance: number;
			currentBalance: number;
		},
		tx?: TTx,
	): Promise<TCashBankAccountSelect>;
	updateCashBankAccount(
		organizationId: string,
		id: string,
		patch: {
			name?: string;
			bankName?: string | null;
			accountNumber?: string | null;
			accountHolder?: string | null;
			invoiceUsage?: string | null;
			statementMapping?: Record<string, unknown> | null;
			isPrimary?: boolean;
			isActive?: boolean;
			currentBalance?: number;
		},
		tx?: TTx,
	): Promise<TCashBankAccountSelect | null>;
	/**
	 * Clears `is_primary` on the tenant's other live accounts of the same
	 * invoice usage, so one usage prints one primary account.
	 */
	clearPrimaryForInvoiceUsage(
		organizationId: string,
		usage: string,
		exceptId: string,
	): Promise<void>;
	insertCashBankTransaction(
		row: {
			organizationId: string;
			code: string;
			cashBankAccountId: string;
			transactionDate: string;
			direction: string;
			amount: number;
			description: string | null;
			referenceNumber: string | null;
			status: string;
			balanceAfter: number;
			postedBy: string | null;
			postedAt: Date | null;
			/** Producer of the row, e.g. `cash_transfer` for both legs of a fund transfer. */
			sourceType?: string | null;
			/** Shared by the rows of one producer (the transfer id of both legs). */
			sourceId?: string | null;
		},
		tx?: TTx,
	): Promise<TCashBankTransactionSelect>;
	/** One live movement of the tenant, or `null`. */
	findCashBankTransactionById(
		organizationId: string,
		id: string,
		tx?: TTx,
	): Promise<TCashBankTransactionSelect | null>;
	/** Live movements of one producer, e.g. both legs of a fund transfer. */
	listCashBankTransactionsBySource(
		organizationId: string,
		sourceType: string,
		sourceId: string,
		tx?: TTx,
	): Promise<TCashBankTransactionSelect[]>;
	/**
	 * Flips a `posted` movement to `reversed` with its reason and actor.
	 * Returns `null` when the row is no longer `posted` (a concurrent reversal).
	 */
	markCashBankTransactionReversed(
		organizationId: string,
		id: string,
		reversal: { reason: string; reversedBy: string; reversedAt: Date },
		tx?: TTx,
	): Promise<TCashBankTransactionSelect | null>;
	/** Whether the movement is matched in a live bank-reconciliation item. */
	isCashBankTransactionMatched(
		organizationId: string,
		id: string,
		tx?: TTx,
	): Promise<boolean>;
	/** Fetches one page of cash/bank movements, newest first. */
	paginateTransactions(
		request: TCashBankTransactionPaginationRequest,
	): Promise<TPaginationResult<TCashBankTransactionSelect>>;
	/**
	 * Posted cash in/out per period for a window (business dates, inclusive),
	 * excluding opening balances. Returns only the periods that have rows.
	 */
	summarizeTransactions(
		organizationId: string,
		range: { from: string; to: string; groupBy: 'month' | 'day' },
	): Promise<TCashFlowSummaryBucket[]>;
	/** Balance recomputed from the posted movements (tests and ops). */
	cashBankAccountBalance(organizationId: string, id: string): Promise<number>;
}
