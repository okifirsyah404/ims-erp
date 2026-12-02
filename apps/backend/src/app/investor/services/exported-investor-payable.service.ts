import type { TTx } from '@drizzle/types';
import { inject, injectable } from 'tsyringe';
import {
	INVESTOR_AGREEMENT_REPOSITORY_TOKEN,
	INVESTOR_FUND_REPOSITORY_TOKEN,
	INVESTOR_INSTALLMENT_REPOSITORY_TOKEN,
	INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY_TOKEN,
	INVESTOR_SETTLEMENT_REPOSITORY_TOKEN,
} from '../constants/di';
import type {
	IExportedInvestorPayableService,
	TInvestorPayableTarget,
	TInvestorPayableType,
} from '../contracts/investor-payable.contract';
import type {
	IAgreementRepository,
	IFundTransactionRepository,
	ILoanInstallmentRepository,
} from '../contracts/investor.repository.interface';
import type { IProfitSharingPeriodRepository, IProjectFundSettlementRepository } from '../contracts/profit-sharing.repository.interface';

/**
 * Investor payout contract for the payment module (ERP-0254, decision 6).
 *
 * @remarks
 * Repository-only, so `PaymentService` can depend on it while the investor
 * services depend on the payment service, without a DI cycle (`elysia-module`
 * rule: exported facades break service cycles; pattern
 * `ExportedFreelanceWageService`). Every payout is paid in full, once:
 *
 * - `investor_withdrawal`: an `approved` capital withdrawal → `paid`;
 * - `investor_installment`: a `scheduled` installment of an active loan →
 *   `paid`; the last one completes the loan agreement;
 * - `investor_profit_share` (B2): a `pending` line of an `approved` period →
 *   `paid` (amount = payable_amount); the period becomes `paid` once no line
 *   is pending;
 * - `project_fund_settlement` (B2): an `approved` settlement → `paid`
 *   (amount = total_amount); its project-fund agreement becomes `completed`.
 *
 * The B2 repositories are optional so the core tests can build the facade
 * without them; without them those two types are not payable (the payment
 * answers `PaymentTargetNotIssuedError`).
 */
@injectable()
export class ExportedInvestorPayableService implements IExportedInvestorPayableService {
	constructor(
		@inject(INVESTOR_FUND_REPOSITORY_TOKEN) private readonly funds: Pick<IFundTransactionRepository, 'findById' | 'update'>,
		@inject(INVESTOR_INSTALLMENT_REPOSITORY_TOKEN)
		private readonly installments: Pick<ILoanInstallmentRepository, 'findById' | 'update' | 'countScheduled'>,
		@inject(INVESTOR_AGREEMENT_REPOSITORY_TOKEN) private readonly agreements: Pick<IAgreementRepository, 'findById' | 'update'>,
		@inject(INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY_TOKEN)
		private readonly periods?: Pick<IProfitSharingPeriodRepository, 'findById' | 'update' | 'findLineById' | 'updateLine' | 'countPendingLines'>,
		@inject(INVESTOR_SETTLEMENT_REPOSITORY_TOKEN)
		private readonly settlements?: Pick<IProjectFundSettlementRepository, 'findById' | 'update'>,
	) {}

	async payable(type: TInvestorPayableType, id: string, tx?: unknown): Promise<TInvestorPayableTarget | null> {
		const outer = tx as TTx | undefined;
		switch (type) {
			case 'investor_withdrawal':
				return this.payableWithdrawal(id, outer);
			case 'investor_installment':
				return this.payableInstallment(id, outer);
			case 'investor_profit_share':
				return this.payableProfitShare(id, outer);
			case 'project_fund_settlement':
				return this.payableSettlement(id, outer);
		}
	}

	async markPaid(type: TInvestorPayableType, id: string, paymentId: string, paidOn: string, tx: TTx): Promise<void> {
		switch (type) {
			case 'investor_withdrawal':
				return this.markWithdrawalPaid(id, paymentId, paidOn, tx);
			case 'investor_installment':
				return this.markInstallmentPaid(id, paymentId, paidOn, tx);
			case 'investor_profit_share':
				return this.markProfitSharePaid(id, paymentId, paidOn, tx);
			case 'project_fund_settlement':
				return this.markSettlementPaid(id, paymentId, paidOn, tx);
		}
	}

	/* ------------------------------------------------------------ B1: withdrawal */

	private async payableWithdrawal(id: string, tx?: TTx): Promise<TInvestorPayableTarget | null> {
		const fund = await this.funds.findById(id, tx);
		if (!fund || fund.direction !== 'out' || fund.status !== 'approved') return null;
		return { outstanding: fund.amount, counterpartyId: fund.investorId };
	}

	/** Paid on the payment date: the capital leaves from that day (decision 5). */
	private async markWithdrawalPaid(id: string, paymentId: string, paidOn: string, tx: TTx): Promise<void> {
		const fund = await this.funds.findById(id, tx);
		if (!fund || fund.direction !== 'out' || fund.status !== 'approved') return;
		await this.funds.update(id, { status: 'paid', paymentId, effectiveDate: paidOn }, tx);
	}

	/* ----------------------------------------------------------- B1: installment */

	private async payableInstallment(id: string, tx?: TTx): Promise<TInvestorPayableTarget | null> {
		const installment = await this.installments.findById(id, tx);
		if (!installment || installment.status !== 'scheduled') return null;
		const agreement = await this.agreements.findById(installment.agreementId, tx);
		if (!agreement || agreement.kind !== 'loan' || agreement.status !== 'active') return null;
		return { outstanding: installment.totalAmount, counterpartyId: agreement.investorId };
	}

	private async markInstallmentPaid(id: string, paymentId: string, paidOn: string, tx: TTx): Promise<void> {
		const installment = await this.installments.findById(id, tx);
		if (!installment || installment.status !== 'scheduled') return;
		await this.installments.update(id, { status: 'paid', paidOn, paymentId }, tx);
		// The last installment completes the loan.
		if ((await this.installments.countScheduled(installment.agreementId, tx)) === 0) {
			await this.agreements.update(installment.agreementId, { status: 'completed' }, tx);
		}
	}

	/* ------------------------------------------------- B2: profit-share line */

	/** A `pending` line of an `approved` period; the amount is its payable amount. */
	protected async payableProfitShare(id: string, tx?: TTx): Promise<TInvestorPayableTarget | null> {
		if (!this.periods) return null;
		const line = await this.periods.findLineById(id, tx);
		if (!line || line.status !== 'pending' || line.payableAmount <= 0) return null;
		const period = await this.periods.findById(line.periodId, tx);
		if (!period || period.status !== 'approved') return null;
		return { outstanding: line.payableAmount, counterpartyId: line.investorId };
	}

	/** Line `paid`; the period `paid` once no line is pending (skipped lines need no payment). */
	protected async markProfitSharePaid(id: string, paymentId: string, paidOn: string, tx: TTx): Promise<void> {
		if (!this.periods) return;
		const line = await this.periods.findLineById(id, tx);
		if (!line || line.status !== 'pending') return;
		await this.periods.updateLine(id, { status: 'paid', paidOn, paymentId }, tx);
		if ((await this.periods.countPendingLines(line.periodId, tx)) === 0) {
			await this.periods.update(line.periodId, { status: 'paid', paidAt: new Date() }, tx);
		}
	}

	/* -------------------------------------------- B2: project-fund settlement */

	/** An `approved` settlement; the amount is principal + share. */
	protected async payableSettlement(id: string, tx?: TTx): Promise<TInvestorPayableTarget | null> {
		if (!this.settlements) return null;
		const settlement = await this.settlements.findById(id, tx);
		if (!settlement || settlement.status !== 'approved' || settlement.totalAmount <= 0) return null;
		return { outstanding: settlement.totalAmount, counterpartyId: settlement.investorId };
	}

	/** Settlement `paid`, its project-fund agreement `completed`. */
	protected async markSettlementPaid(id: string, paymentId: string, paidOn: string, tx: TTx): Promise<void> {
		if (!this.settlements) return;
		const settlement = await this.settlements.findById(id, tx);
		if (!settlement || settlement.status !== 'approved') return;
		await this.settlements.update(id, { status: 'paid', paidOn, paymentId }, tx);
		await this.agreements.update(settlement.agreementId, { status: 'completed' }, tx);
	}
}
