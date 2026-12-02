import { INVESTOR_LEDGER_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { InvestorLedgerService } from '@app/finance/services/investor-ledger.service';
import { PAYMENT_SERVICE_TOKEN } from '@app/payment/constants/di';
import type { IPaymentService } from '@app/payment/contracts/payment.service.interface';
import type { TFundTransactionSelect, TLoanInstallmentSelect } from '@drizzle/schemas/investor.schema';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import type { AuditWriter } from '@shared/audit';
import { inject, injectable } from 'tsyringe';
import {
	INVESTOR_AGREEMENT_REPOSITORY_TOKEN,
	INVESTOR_AUDIT_WRITER_TOKEN,
	INVESTOR_FUND_REPOSITORY_TOKEN,
	INVESTOR_INSTALLMENT_REPOSITORY_TOKEN,
	INVESTOR_NOTIFICATION_SERVICE_TOKEN,
	INVESTOR_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TInvestorActor } from '../contracts/investor-actor';
import type { TFundTransactionView, TInstallmentView, TInvestorPayoutBody } from '../contracts/investor.contract';
import type {
	IAgreementRepository,
	IFundTransactionRepository,
	IInvestorRepository,
	ILoanInstallmentRepository,
} from '../contracts/investor.repository.interface';
import {
	InvestorAgreementError,
	InvestorFundError,
	InvestorInstallmentError,
	InvestorNotFoundError,
} from '../errors/investor.errors';
import type { InvestorNotificationService } from './investor-notification.service';

const actorOf = (actor: TInvestorActor) => ({ userId: actor.userId, email: actor.email, ip: actor.ip, userAgent: actor.userAgent });

/**
 * Finance pays investor payouts (ERP-0254, decision 6) through the payment
 * module, pattern of the freelance wage (M09-18): one transaction holds the
 * accrual (when there is one), the executed disbursement (`PaymentService.payNow`)
 * and the investor row the payment stamps through
 * `ExportedInvestorPayableService.markPaid`.
 *
 * - Withdrawal: allocation `investor_withdrawal`; the cash movement clears
 *   investor capital (Dr investor capital / Cr cash).
 * - Installment: first the return accrual (Dr investor loan return expense /
 *   Cr investor loan payable, stored on the installment), then the payment of
 *   the whole installment (allocation `investor_installment`, Dr investor loan
 *   payable / Cr cash). The last installment completes the loan.
 *
 * Profit-share lines and project-fund settlements are paid by profit sharing
 * (part B2) the same way.
 */
@injectable()
export class InvestorPaymentService {
	constructor(
		@inject(INVESTOR_FUND_REPOSITORY_TOKEN)
		private readonly funds: Pick<IFundTransactionRepository, 'lockById' | 'update' | 'findView'>,
		@inject(INVESTOR_INSTALLMENT_REPOSITORY_TOKEN)
		private readonly installments: Pick<ILoanInstallmentRepository, 'lockById' | 'update' | 'findById'>,
		@inject(INVESTOR_AGREEMENT_REPOSITORY_TOKEN) private readonly agreements: Pick<IAgreementRepository, 'findById'>,
		@inject(INVESTOR_REPOSITORY_TOKEN) private readonly investors: Pick<IInvestorRepository, 'findById'>,
		@inject(INVESTOR_LEDGER_SERVICE_TOKEN) private readonly ledger: Pick<InvestorLedgerService, 'postLoanReturnAccrual'>,
		@inject(PAYMENT_SERVICE_TOKEN) private readonly payments: Pick<IPaymentService, 'payNow'>,
		@inject(INVESTOR_AUDIT_WRITER_TOKEN) private readonly audit: Pick<AuditWriter, 'recordInTx'>,
		@inject(INVESTOR_NOTIFICATION_SERVICE_TOKEN) private readonly notifications: Pick<InvestorNotificationService, 'fundDecision'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
	) {}

	/** Pays an approved capital withdrawal; it counts as left from the payment date (decision 5). */
	async payWithdrawal(actor: TInvestorActor, fundId: string, body: TInvestorPayoutBody): Promise<TFundTransactionView> {
		const fund = await this.transactions.run(async (tx) => {
			const current = await this.funds.lockById(fundId, tx);
			if (!current) throw new InvestorNotFoundError('fund');
			if (current.direction !== 'out' || current.status !== 'approved') throw new InvestorFundError('notWithdrawal');
			const payment = await this.payments.payNow(
				{ organizationId: actor.organizationId, actorUserId: actor.userId },
				{
					paymentType: 'disbursement',
					counterpartyType: 'investor',
					counterpartyId: current.investorId,
					amount: current.amount,
					paymentMethod: body.paymentMethod,
					paymentDate: body.paymentDate,
					cashBankAccountId: body.cashBankAccountId,
					referenceNumber: body.referenceNumber,
					notes: `Penarikan modal investor ${current.code}`,
				},
				[{ payableType: 'investor_withdrawal', payableId: current.id, amount: current.amount }],
				tx,
			);
			const paid = (await this.funds.update(current.id, { paidBy: actor.userId }, tx)) ?? current;
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'investor_fund.paid',
					targetType: 'investor_fund_transaction',
					targetId: current.id,
					organizationId: actor.organizationId,
					meta: { code: current.code, amount: current.amount, paymentId: payment.id, paymentCode: payment.code },
				},
				tx,
			);
			return paid;
		});
		await this.notifyPaid(fund);
		const view = await this.funds.findView(fund.id);
		if (!view) throw new InvestorNotFoundError('fund');
		return view;
	}

	/** Pays one scheduled installment of an active loan (principal + return). */
	async payInstallment(actor: TInvestorActor, installmentId: string, body: TInvestorPayoutBody): Promise<TInstallmentView> {
		await this.transactions.run(async (tx) => {
			const installment = await this.installments.lockById(installmentId, tx);
			if (!installment) throw new InvestorNotFoundError('installment');
			if (installment.status !== 'scheduled') throw new InvestorInstallmentError();
			const agreement = await this.agreements.findById(installment.agreementId, tx);
			if (!agreement || agreement.kind !== 'loan' || agreement.status !== 'active') {
				throw new InvestorAgreementError('notActiveLoan');
			}
			const description = `Cicilan ${installment.sequence} pinjaman investor ${agreement.code}`;
			if (installment.returnAmount > 0) {
				const journalEntryId = await this.ledger.postLoanReturnAccrual(tx, {
					organizationId: actor.organizationId,
					actorUserId: actor.userId,
					installmentId: installment.id,
					investorId: agreement.investorId,
					amount: installment.returnAmount,
					entryDate: body.paymentDate,
					description,
				});
				await this.installments.update(installment.id, { journalEntryId }, tx);
			}
			const payment = await this.payments.payNow(
				{ organizationId: actor.organizationId, actorUserId: actor.userId },
				{
					paymentType: 'disbursement',
					counterpartyType: 'investor',
					counterpartyId: agreement.investorId,
					amount: installment.totalAmount,
					paymentMethod: body.paymentMethod,
					paymentDate: body.paymentDate,
					cashBankAccountId: body.cashBankAccountId,
					referenceNumber: body.referenceNumber,
					notes: description,
				},
				[{ payableType: 'investor_installment', payableId: installment.id, amount: installment.totalAmount }],
				tx,
			);
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'loan_installment.paid',
					targetType: 'loan_installment',
					targetId: installment.id,
					organizationId: actor.organizationId,
					meta: {
						agreementCode: agreement.code,
						sequence: installment.sequence,
						principalAmount: installment.principalAmount,
						returnAmount: installment.returnAmount,
						totalAmount: installment.totalAmount,
						paymentId: payment.id,
						paymentCode: payment.code,
					},
				},
				tx,
			);
		});
		const paid = await this.installments.findById(installmentId);
		if (!paid) throw new InvestorNotFoundError('installment');
		return toInstallmentView(paid);
	}

	private async notifyPaid(fund: TFundTransactionSelect): Promise<void> {
		const investor = await this.investors.findById(fund.investorId);
		if (investor) await this.notifications.fundDecision(investor, fund, 'paid');
	}
}

function toInstallmentView(row: TLoanInstallmentSelect): TInstallmentView {
	return { ...row, overdue: false };
}
