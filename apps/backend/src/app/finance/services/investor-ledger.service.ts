import type { TTx } from '@drizzle/types';
import { inject, injectable } from 'tsyringe';
import {
	CASH_BANK_SERVICE_TOKEN,
	JOURNAL_REPOSITORY_TOKEN,
	POSTING_RULE_SERVICE_TOKEN,
	POSTING_SERVICE_TOKEN,
} from '../constants/di';
import type { IJournalRepository } from '../contracts/journal.repository.interface';
import type { TPostingEventType, TPostingRole } from '../constants/posting-roles';
import { cashBankJournalKey, type CashBankService } from './cash-bank.service';
import type { PostingRuleService } from './posting-rule.service';
import type { PostingService } from './posting.service';

/** `source_type` of an investor money movement on the cash/bank row and its journal (same as the seeder). */
export const INVESTOR_FUND_SOURCE_TYPE = 'investor_fund_transaction';

/** The agreement kinds whose received money posts a receipt. */
export type TInvestorReceiptKind = 'capital' | 'loan' | 'project_fund';

/** Posting event and credit role of a received deposit, per agreement kind (M11-4 seeder, ADR-0033). */
const RECEIPT_POSTING: Record<TInvestorReceiptKind, { eventType: TPostingEventType; role: TPostingRole }> = {
	capital: { eventType: 'investor.capital_received', role: 'investor_capital' },
	loan: { eventType: 'investor.loan_received', role: 'investor_loan_payable' },
	project_fund: { eventType: 'investor.project_fund_received', role: 'investor_project_fund' },
};

/** Input of {@link InvestorLedgerService.postReceipt}. */
export type TInvestorReceiptInput = {
	organizationId: string;
	actorUserId: string;
	/** `investor.fund_transactions.id`: the cash row and journal point back at it. */
	fundTransactionId: string;
	kind: TInvestorReceiptKind;
	cashBankAccountId: string;
	/** Business date the money arrived (`YYYY-MM-DD`). */
	effectiveDate: string;
	/** IDR minor units, > 0. */
	amount: number;
	description: string;
	/** Shown on the cash/bank row, e.g. the fund transaction code. */
	referenceNumber: string;
};

/** Input of {@link InvestorLedgerService.postAccrual}. */
export type TInvestorAccrualInput = {
	organizationId: string;
	actorUserId: string;
	eventType: TPostingEventType;
	debitRole: TPostingRole;
	creditRole: TPostingRole;
	/** IDR minor units, > 0. */
	amount: number;
	/** Business date of the entry (`YYYY-MM-DD`). */
	entryDate: string;
	/** The investor record behind the entry, e.g. `loan_installment`, `profit_sharing_period`. */
	sourceType: string;
	sourceId: string;
	description: string;
	/** `investor.investors.id` for the line party, when one investor is concerned. */
	investorId?: string | null;
	/** Project dimension of the lines (project-fund settlements). */
	projectId?: string | null;
};

/**
 * The investor journals (ERP-0254, ADR-0033): finance's contract for the
 * Investor module, always posted inside the investor module's transaction.
 *
 * @remarks
 * Finance keeps no investor data; the investor rows store the journal id this
 * returns. Kept apart from `ExportedFinanceService` like
 * `FreelanceWageLedgerService`, so it only depends on posting, posting rules,
 * the cash/bank service and the journal lookup.
 *
 * - {@link postReceipt}: money received from an investor is a cash movement
 *   (Dr cash/bank / Cr the role of the agreement kind) through
 *   `CashBankService.postMovement`, exactly like the M11-4 seeder.
 * - {@link postAccrual}: a two-line business event (Dr one role / Cr another),
 *   reused for the loan return (here) and the profit-share and project-share
 *   accruals (profit sharing, B2). The payment that follows clears the payable
 *   through the ledger settlement port.
 * - {@link reverse}: the append-only mirror of an accrual (a cancelled period
 *   or settlement).
 *
 * The journals use source module `finance` (the investor module is not a
 * journal source module); `source_type`/`source_id` name the investor record.
 */
@injectable()
export class InvestorLedgerService {
	constructor(
		@inject(POSTING_SERVICE_TOKEN) private readonly posting: Pick<PostingService, 'postBusinessEvent' | 'reverse'>,
		@inject(POSTING_RULE_SERVICE_TOKEN) private readonly rules: Pick<PostingRuleService, 'resolveAccountId'>,
		@inject(CASH_BANK_SERVICE_TOKEN) private readonly cashBank: Pick<CashBankService, 'postMovement'>,
		@inject(JOURNAL_REPOSITORY_TOKEN) private readonly journals: Pick<IJournalRepository, 'findPostedEntryByIdempotencyKey'>,
	) {}

	/** Posts the cash movement of a received deposit and returns its journal entry id. */
	async postReceipt(tx: TTx, input: TInvestorReceiptInput): Promise<string> {
		const { eventType, role } = RECEIPT_POSTING[input.kind];
		const counterpartAccountId = await this.rules.resolveAccountId(
			input.organizationId,
			{ eventType, role, discriminatorType: null, discriminatorValue: null },
			tx,
		);
		const movement = await this.cashBank.postMovement(
			{ organizationId: input.organizationId, actorUserId: input.actorUserId },
			{
				cashBankAccountId: input.cashBankAccountId,
				transactionDate: input.effectiveDate,
				direction: 'in',
				amount: input.amount,
				description: input.description.slice(0, 500),
				referenceNumber: input.referenceNumber,
				counterpartAccountId,
				sourceType: INVESTOR_FUND_SOURCE_TYPE,
				sourceId: input.fundTransactionId,
			},
			tx,
		);
		const journal = await this.journals.findPostedEntryByIdempotencyKey(
			input.organizationId,
			cashBankJournalKey(input.cashBankAccountId, movement.code),
			tx,
		);
		if (!journal) throw new Error(`Journal of cash movement ${movement.code} not found`);
		return journal.id;
	}

	/** Posts a two-line accrual (Dr `debitRole` / Cr `creditRole`) and returns its journal entry id. */
	async postAccrual(tx: TTx, input: TInvestorAccrualInput): Promise<string> {
		const dimensions = {
			partyType: input.investorId ? 'investor' : null,
			partyId: input.investorId ?? null,
			projectId: input.projectId ?? null,
		};
		const { entry } = await this.posting.postBusinessEvent(tx, {
			organizationId: input.organizationId,
			entryDate: input.entryDate,
			sourceModule: 'finance',
			sourceType: input.sourceType,
			sourceId: input.sourceId,
			idempotencyKey: `${input.sourceType}:${input.sourceId}`,
			eventType: input.eventType,
			description: input.description.slice(0, 500),
			actorUserId: input.actorUserId,
			lines: [
				{ role: input.debitRole, debit: input.amount, credit: 0, ...dimensions },
				{ role: input.creditRole, debit: 0, credit: input.amount, ...dimensions },
			],
		});
		return entry.id;
	}

	/**
	 * The return part of a paid loan installment (G14): Dr investor loan return
	 * expense / Cr investor loan payable. The payment then clears the payable
	 * for the whole installment (principal + return).
	 */
	postLoanReturnAccrual(
		tx: TTx,
		input: {
			organizationId: string;
			actorUserId: string;
			installmentId: string;
			investorId: string;
			amount: number;
			entryDate: string;
			description: string;
		},
	): Promise<string> {
		return this.postAccrual(tx, {
			organizationId: input.organizationId,
			actorUserId: input.actorUserId,
			eventType: 'investor.loan_return_accrued',
			debitRole: 'investor_loan_return_expense',
			creditRole: 'investor_loan_payable',
			amount: input.amount,
			entryDate: input.entryDate,
			sourceType: 'loan_installment',
			sourceId: input.installmentId,
			description: input.description,
			investorId: input.investorId,
		});
	}

	/** Reverses an accrual (append-only mirrored entry). */
	async reverse(tx: TTx, organizationId: string, journalEntryId: string, actorUserId: string, reason: string): Promise<void> {
		await this.posting.reverse(tx, organizationId, journalEntryId, actorUserId, {
			description: `Investor entry cancelled: ${reason}`.slice(0, 500),
		});
	}
}
