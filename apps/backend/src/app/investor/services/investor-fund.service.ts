import { INVESTOR_LEDGER_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { InvestorLedgerService, TInvestorReceiptKind } from '@app/finance/services/investor-ledger.service';
import type { FundSource, TFundTransactionSelect, TInvestorSelect } from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { AuditWriter } from '@shared/audit';
import { businessDateOf } from '@utils/business-date.util';
import { DateTime } from 'luxon';
import { inject, injectable } from 'tsyringe';
import {
	INVESTOR_AGREEMENT_REPOSITORY_TOKEN,
	INVESTOR_AUDIT_WRITER_TOKEN,
	INVESTOR_FUND_REPOSITORY_TOKEN,
	INVESTOR_INSTALLMENT_REPOSITORY_TOKEN,
	INVESTOR_NOTIFICATION_SERVICE_TOKEN,
	INVESTOR_NUMBERING_SERVICE_TOKEN,
	INVESTOR_PROFIT_SHARING_PAYABLES_TOKEN,
	INVESTOR_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TInvestorActor } from '../contracts/investor-actor';
import type {
	TFundApproveBody,
	TFundCreateBody,
	TFundListQuery,
	TFundTransactionView,
	TInvestorPayables,
	TPortalFundRequestInput,
} from '../contracts/investor.contract';
import type {
	IAgreementRepository,
	IFundTransactionRepository,
	IInvestorRepository,
	ILoanInstallmentRepository,
} from '../contracts/investor.repository.interface';
import {
	InvestorFundError,
	InvestorNotFoundError,
	InvestorStateError,
	InvestorWithdrawalLimitError,
} from '../errors/investor.errors';
import type { InvestorNotificationService } from './investor-notification.service';
import type { InvestorNumberingService } from './investor-numbering.service';
import type { ProfitSharingPayablesService } from './profit-sharing-payables.service';

/** Capital position of one investor (decision 3). */
export type TCapitalAvailability = {
	/** Σ received capital − Σ paid withdrawals. */
	balance: number;
	/** Σ withdrawals `submitted` or `approved`. */
	pending: number;
	/** What a new withdrawal may still take: `balance − pending`. */
	available: number;
};

/** A received deposit to record (with its cash movement and journal). */
export type TReceiptInput = {
	investorId: string;
	agreementId: string;
	kind: TInvestorReceiptKind;
	source: FundSource;
	amount: number;
	effectiveDate: string;
	cashBankAccountId: string;
	proofDocumentId?: string | null;
	note?: string | null;
};

const actorOf = (actor: TInvestorActor) => ({ userId: actor.userId, email: actor.email, ip: actor.ip, userAgent: actor.userAgent });

/**
 * Money in and out of the investor accounts (ERP-0254, G3/G17, decision 3).
 *
 * @remarks
 * - A received deposit (`in` → `received`) posts its cash movement and journal
 *   in the same transaction ({@link recordReceipt}, finance's
 *   `InvestorLedgerService.postReceipt`).
 * - A withdrawal (`out`) is approved by the owner, then paid by Finance
 *   (`InvestorPaymentService`). Pending withdrawals reserve the balance: a
 *   new or approved withdrawal never exceeds `balance − pending` (the investor
 *   row is locked while the balance is read, so two requests cannot race).
 * - Portal requests (part B3) come through {@link requestFromPortal} and
 *   {@link cancelByInvestor}; the owner is notified of each new request and the
 *   investor is emailed every decision.
 */
@injectable()
export class InvestorFundService {
	constructor(
		@inject(INVESTOR_FUND_REPOSITORY_TOKEN) private readonly funds: IFundTransactionRepository,
		@inject(INVESTOR_REPOSITORY_TOKEN)
		private readonly investors: Pick<IInvestorRepository, 'findById' | 'lockById' | 'positions'>,
		@inject(INVESTOR_AGREEMENT_REPOSITORY_TOKEN) private readonly agreements: Pick<IAgreementRepository, 'findCapital' | 'findById'>,
		@inject(INVESTOR_INSTALLMENT_REPOSITORY_TOKEN) private readonly installments: Pick<ILoanInstallmentRepository, 'listPayable'>,
		@inject(INVESTOR_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<InvestorNumberingService, 'next'>,
		@inject(INVESTOR_LEDGER_SERVICE_TOKEN) private readonly ledger: Pick<InvestorLedgerService, 'postReceipt'>,
		@inject(INVESTOR_AUDIT_WRITER_TOKEN) private readonly audit: Pick<AuditWriter, 'record' | 'recordInTx'>,
		@inject(INVESTOR_NOTIFICATION_SERVICE_TOKEN)
		private readonly notifications: Pick<InvestorNotificationService, 'requestSubmitted' | 'fundDecision'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
		/** B2: pending profit-share lines and approved settlements; optional for the core tests. */
		@inject(INVESTOR_PROFIT_SHARING_PAYABLES_TOKEN)
		private readonly profitSharing?: Pick<ProfitSharingPayablesService, 'profitShares' | 'settlementsToPay'>,
	) {}

	/* --------------------------------------------------------------- reads */

	list(query: TFundListQuery): Promise<TPaginationResult<TFundTransactionView>> {
		return this.funds.paginate(query);
	}

	async get(id: string): Promise<TFundTransactionView> {
		const row = await this.funds.findView(id);
		if (!row) throw new InvestorNotFoundError('fund');
		return row;
	}

	/** Capital position of an investor; pass the transaction that locked the investor row. */
	async capitalAvailability(investorId: string, tx?: TTx): Promise<TCapitalAvailability> {
		const [position] = await this.investors.positions([investorId], tx);
		const balance = position?.capitalBalance ?? 0;
		const pending = position?.pendingWithdrawals ?? 0;
		return { balance, pending, available: balance - pending };
	}

	/** What Finance has to pay, profit-share lines and settlements (B2) included. */
	async payables(today: string = businessDateOf()): Promise<TInvestorPayables> {
		const until = DateTime.fromISO(today, { zone: 'Asia/Jakarta' }).plus({ days: 30 }).toISODate()!;
		const [withdrawals, installments, profitShares, settlements] = await Promise.all([
			this.funds.listApprovedWithdrawals(),
			this.installments.listPayable(until),
			this.profitSharing ? this.profitSharing.profitShares() : Promise.resolve([]),
			this.profitSharing ? this.profitSharing.settlementsToPay() : Promise.resolve([]),
		]);
		return {
			withdrawals,
			installments: installments.map((row) => ({ ...row, overdue: row.dueDate < today })),
			profitShares,
			settlements,
		};
	}

	/* ------------------------------------------------------------- receipts */

	/**
	 * Records money received from an investor inside the caller's transaction:
	 * the fund row (`received`), the cash movement and its journal (Dr
	 * cash/bank / Cr the role of the agreement kind). Used by the investor
	 * registration (initial capital), agreement activation and owner entries.
	 */
	async recordReceipt(tx: TTx, actor: TInvestorActor, input: TReceiptInput): Promise<TFundTransactionSelect> {
		const now = new Date();
		const code = await this.numbering.next('fund_transaction', { date: dateOf(input.effectiveDate), tx });
		const fund = await this.funds.insert(
			{
				code,
				investorId: input.investorId,
				agreementId: input.agreementId,
				direction: 'in',
				source: input.source,
				amount: input.amount,
				status: 'received',
				transferDate: input.effectiveDate,
				effectiveDate: input.effectiveDate,
				proofDocumentId: input.proofDocumentId ?? null,
				cashBankAccountId: input.cashBankAccountId,
				note: input.note ?? null,
				requestedBy: actor.userId,
				decidedBy: actor.userId,
				decidedAt: now,
			},
			tx,
		);
		return this.postReceipt(tx, actor, fund, input.kind, input.effectiveDate, input.cashBankAccountId);
	}

	/* ---------------------------------------------------------- owner entries */

	/**
	 * Owner entry: a capital deposit is received at once (with its journal); a
	 * withdrawal is approved at once and waits for Finance.
	 */
	async createOwnerEntry(actor: TInvestorActor, body: TFundCreateBody): Promise<TFundTransactionView> {
		const { fund, investor } = await this.transactions.run(async (tx) => {
			const investor = await this.lockActiveInvestor(body.investorId, tx);
			const capital = await this.agreements.findCapital(investor.id, tx);
			if (!capital || capital.status !== 'active') throw new InvestorStateError('capitalMissing');
			if (body.direction === 'in') {
				const fund = await this.recordReceipt(tx, actor, {
					investorId: investor.id,
					agreementId: capital.id,
					kind: 'capital',
					source: 'owner_entry',
					amount: body.amount,
					effectiveDate: body.effectiveDate,
					cashBankAccountId: body.cashBankAccountId,
					proofDocumentId: body.proofDocumentId,
					note: body.note,
				});
				await this.audit.recordInTx(
					{
						actor: actorOf(actor),
						action: 'investor_fund.received',
						targetType: 'investor_fund_transaction',
						targetId: fund.id,
						organizationId: actor.organizationId,
						meta: AuditWriter.selfApproved({ code: fund.code, amount: fund.amount, source: 'owner_entry' }),
					},
					tx,
				);
				return { fund, investor };
			}
			const { available } = await this.capitalAvailability(investor.id, tx);
			if (body.amount > available) throw new InvestorWithdrawalLimitError(available);
			const now = new Date();
			const fund = await this.funds.insert(
				{
					code: await this.numbering.next('fund_transaction', { tx }),
					investorId: investor.id,
					agreementId: capital.id,
					direction: 'out',
					source: 'owner_entry',
					amount: body.amount,
					status: 'approved',
					note: body.note,
					requestedBy: actor.userId,
					decidedBy: actor.userId,
					decidedAt: now,
				},
				tx,
			);
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'investor_fund.approved',
					targetType: 'investor_fund_transaction',
					targetId: fund.id,
					organizationId: actor.organizationId,
					meta: AuditWriter.selfApproved({ code: fund.code, amount: fund.amount, source: 'owner_entry' }),
				},
				tx,
			);
			return { fund, investor };
		});
		await this.notifications.fundDecision(investor, fund, fund.direction === 'in' ? 'received' : 'approved');
		return this.get(fund.id);
	}

	/* ------------------------------------------------------------- decisions */

	/**
	 * Approves a submitted request: a deposit becomes `received` with its
	 * journal (date and cash/bank account required); a withdrawal becomes
	 * `approved` after the balance is checked again.
	 */
	async approve(actor: TInvestorActor, id: string, body: TFundApproveBody): Promise<TFundTransactionView> {
		const { fund, investor } = await this.transactions.run(async (tx) => {
			const current = await this.funds.lockById(id, tx);
			if (!current) throw new InvestorNotFoundError('fund');
			if (current.status !== 'submitted') throw new InvestorFundError('state');
			const investor = await this.lockActiveInvestor(current.investorId, tx);
			const selfApproved = current.requestedBy === actor.userId;
			const now = new Date();
			if (current.direction === 'in') {
				if (!body.effectiveDate || !body.cashBankAccountId) throw new InvestorFundError('receiptRequired');
				const agreement = await this.agreements.findById(current.agreementId, tx);
				if (!agreement) throw new InvestorNotFoundError('agreement');
				const updated = await this.funds.update(
					current.id,
					{ status: 'received', decidedBy: actor.userId, decidedAt: now, effectiveDate: body.effectiveDate },
					tx,
				);
				const fund = await this.postReceipt(tx, actor, updated ?? current, agreement.kind, body.effectiveDate, body.cashBankAccountId);
				await this.audit.recordInTx(
					{
						actor: actorOf(actor),
						action: 'investor_fund.received',
						targetType: 'investor_fund_transaction',
						targetId: fund.id,
						organizationId: actor.organizationId,
						meta: this.decisionMeta(fund, selfApproved),
					},
					tx,
				);
				return { fund, investor };
			}
			const { available } = await this.capitalAvailability(investor.id, tx);
			// `pending` already reserves this request, so it still fits while
			// `balance − pending ≥ 0` (another withdrawal may have been paid meanwhile).
			if (available < 0) throw new InvestorWithdrawalLimitError(available + current.amount);
			const fund = (await this.funds.update(current.id, { status: 'approved', decidedBy: actor.userId, decidedAt: now }, tx)) ?? current;
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'investor_fund.approved',
					targetType: 'investor_fund_transaction',
					targetId: fund.id,
					organizationId: actor.organizationId,
					meta: this.decisionMeta(fund, selfApproved),
				},
				tx,
			);
			return { fund, investor };
		});
		await this.notifications.fundDecision(investor, fund, fund.direction === 'in' ? 'received' : 'approved');
		return this.get(fund.id);
	}

	/** Rejects a submitted request, or an approved withdrawal Finance has not paid yet. */
	async reject(actor: TInvestorActor, id: string, reason: string): Promise<TFundTransactionView> {
		const { fund, investor } = await this.transactions.run(async (tx) => {
			const current = await this.funds.lockById(id, tx);
			if (!current) throw new InvestorNotFoundError('fund');
			const open = current.status === 'submitted' || (current.direction === 'out' && current.status === 'approved');
			if (!open) throw new InvestorFundError('state');
			const investor = await this.investors.findById(current.investorId, tx);
			if (!investor) throw new InvestorNotFoundError();
			const fund =
				(await this.funds.update(
					current.id,
					{ status: 'rejected', rejectionReason: reason, decidedBy: actor.userId, decidedAt: new Date() },
					tx,
				)) ?? current;
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'investor_fund.rejected',
					targetType: 'investor_fund_transaction',
					targetId: fund.id,
					organizationId: actor.organizationId,
					meta: { code: fund.code, amount: fund.amount, direction: fund.direction, previousStatus: current.status, reason },
				},
				tx,
			);
			return { fund, investor };
		});
		await this.notifications.fundDecision(investor, fund, 'rejected', reason);
		return this.get(fund.id);
	}

	/* ------------------------------------------------- portal (part B3 calls) */

	/**
	 * A deposit or withdrawal request from the investor portal (B3). A deposit
	 * needs the stored transfer proof; a withdrawal may not exceed the capital
	 * still free (decision 3). The owner is notified in-app.
	 *
	 * @param investorId - The investor of the portal session (`ctx.investor.id`)
	 * @param userId - The portal login (`requested_by`)
	 */
	async requestFromPortal(investorId: string, userId: string, input: TPortalFundRequestInput): Promise<TFundTransactionView> {
		if (!Number.isSafeInteger(input.amount) || input.amount <= 0) throw new InvestorFundError('state');
		if (input.direction === 'in' && !input.proofDocumentId) throw new InvestorFundError('proofRequired');
		const { fund, investor } = await this.transactions.run(async (tx) => {
			const investor = await this.lockActiveInvestor(investorId, tx);
			const capital = await this.agreements.findCapital(investor.id, tx);
			if (!capital || capital.status !== 'active') throw new InvestorStateError('capitalMissing');
			if (input.direction === 'out') {
				const { available } = await this.capitalAvailability(investor.id, tx);
				if (input.amount > available) throw new InvestorWithdrawalLimitError(available);
			}
			const fund = await this.funds.insert(
				{
					code: await this.numbering.next('fund_transaction', { tx }),
					investorId: investor.id,
					agreementId: capital.id,
					direction: input.direction,
					source: 'portal_request',
					amount: input.amount,
					status: 'submitted',
					transferDate: input.direction === 'in' ? (input.transferDate ?? null) : null,
					proofDocumentId: input.direction === 'in' ? (input.proofDocumentId ?? null) : null,
					note: input.note ?? null,
					requestedBy: userId,
				},
				tx,
			);
			await this.audit.recordInTx(
				{
					actor: { userId },
					action: 'investor_fund.created',
					targetType: 'investor_fund_transaction',
					targetId: fund.id,
					organizationId: null,
					meta: { code: fund.code, amount: fund.amount, direction: fund.direction, source: 'portal_request' },
				},
				tx,
			);
			return { fund, investor };
		});
		await this.notifications.requestSubmitted(investor, fund);
		return this.get(fund.id);
	}

	/** The investor cancels its own request while it is still `submitted` (decision 3). */
	async cancelByInvestor(investorId: string, fundId: string, userId?: string): Promise<TFundTransactionView> {
		await this.transactions.run(async (tx) => {
			const current = await this.funds.lockById(fundId, tx);
			if (!current || current.investorId !== investorId || current.source !== 'portal_request') {
				throw new InvestorFundError('notOwnRequest');
			}
			if (current.status !== 'submitted') throw new InvestorFundError('state');
			await this.funds.update(current.id, { status: 'cancelled', cancelledAt: new Date() }, tx);
			await this.audit.recordInTx(
				{
					actor: { userId: userId ?? current.requestedBy ?? 'system' },
					action: 'investor_fund.cancelled',
					targetType: 'investor_fund_transaction',
					targetId: current.id,
					organizationId: null,
					meta: { code: current.code, amount: current.amount, direction: current.direction },
				},
				tx,
			);
		});
		return this.get(fundId);
	}

	/* ------------------------------------------------------------- internals */

	private async lockActiveInvestor(investorId: string, tx: TTx): Promise<TInvestorSelect> {
		const investor = await this.investors.lockById(investorId, tx);
		if (!investor) throw new InvestorNotFoundError();
		if (investor.status !== 'active') throw new InvestorStateError('inactive');
		return investor;
	}

	/** Posts the receipt of a received fund row and stores the cash/bank account and journal on it. */
	private async postReceipt(
		tx: TTx,
		actor: TInvestorActor,
		fund: TFundTransactionSelect,
		kind: TInvestorReceiptKind,
		effectiveDate: string,
		cashBankAccountId: string,
	): Promise<TFundTransactionSelect> {
		const journalEntryId = await this.ledger.postReceipt(tx, {
			organizationId: actor.organizationId,
			actorUserId: actor.userId,
			fundTransactionId: fund.id,
			kind,
			cashBankAccountId,
			effectiveDate,
			amount: fund.amount,
			description: `Investor ${kind === 'capital' ? 'capital' : kind === 'loan' ? 'loan' : 'project fund'} ${fund.code}`,
			referenceNumber: fund.code,
		});
		return (await this.funds.update(fund.id, { cashBankAccountId, journalEntryId }, tx)) ?? fund;
	}

	private decisionMeta(fund: TFundTransactionSelect, selfApproved: boolean): Record<string, unknown> {
		const meta = { code: fund.code, amount: fund.amount, direction: fund.direction, source: fund.source };
		return selfApproved ? AuditWriter.selfApproved(meta) : meta;
	}
}

/** Noon Jakarta of a business date (numbering period). */
function dateOf(businessDate: string): Date {
	return new Date(`${businessDate}T12:00:00+07:00`);
}
