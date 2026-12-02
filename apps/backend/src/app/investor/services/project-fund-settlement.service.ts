import { INVESTOR_LEDGER_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { InvestorLedgerService } from '@app/finance/services/investor-ledger.service';
import { PAYMENT_SERVICE_TOKEN } from '@app/payment/constants/di';
import type { IPaymentService } from '@app/payment/contracts/payment.service.interface';
import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import type { TProjectFundSettlementSelect } from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import { percentOf } from '@ims-erp/common/money';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { AuditWriter } from '@shared/audit';
import { businessDateOf } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import {
	INVESTOR_AGREEMENT_REPOSITORY_TOKEN,
	INVESTOR_AUDIT_WRITER_TOKEN,
	INVESTOR_NUMBERING_SERVICE_TOKEN,
	INVESTOR_SETTLEMENT_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TInvestorActor } from '../contracts/investor-actor';
import type { TInvestorPayoutBody } from '../contracts/investor.contract';
import type { IAgreementRepository } from '../contracts/investor.repository.interface';
import type { TProjectSettlementView, TReadySettlement, TSettlementListQuery } from '../contracts/profit-sharing.contract';
import type { IProjectFundSettlementRepository } from '../contracts/profit-sharing.repository.interface';
import { InvestorNotFoundError } from '../errors/investor.errors';
import { ProfitSharingNotFoundError, ProjectSettlementError } from '../errors/profit-sharing.errors';
import { toSettlementViews } from '../utils/settlement-view';
import type { InvestorNumberingService } from './investor-numbering.service';

const actorOf = (actor: TInvestorActor) => ({ userId: actor.userId, email: actor.email, ip: actor.ip, userAgent: actor.userAgent });

/** The investor's share of a margin: nothing when the project made no margin (decision 8). */
const shareOf = (margin: number, marginShareBps: number) => (margin > 0 ? percentOf(margin, marginShareBps) : 0);

/**
 * Project-fund settlements (ERP-0254, IV-2c, G13, decisions 8–9): when the
 * project of an active project fund is `closed`, the owner settles it: the
 * principal received comes back plus the investor's share of the project
 * margin.
 *
 * @remarks
 * - Draft: a snapshot of the margin (`ProjectLookupService.projectMargin`:
 *   contract value − non-voided costs) and of the principal (Σ received
 *   deposits of the agreement). A margin ≤ 0 gives no share; the principal
 *   still comes back.
 * - Approve: the share accrual (Dr project-fund share expense / Cr investor
 *   project fund), none when the share is 0. That expense lowers the profit
 *   after tax the capital pool is computed from, so the profit-sharing period
 *   that includes the approval date only records the share (information,
 *   owner decision Q29); it is never deducted a second time.
 * - Pay: Finance pays principal + share through `PaymentService.payNow`
 *   (allocation `project_fund_settlement`, clears the investor project fund);
 *   the agreement becomes `completed` (stamped by `ExportedInvestorPayableService`).
 */
@injectable()
export class ProjectFundSettlementService {
	constructor(
		@inject(INVESTOR_SETTLEMENT_REPOSITORY_TOKEN) private readonly settlements: IProjectFundSettlementRepository,
		@inject(INVESTOR_AGREEMENT_REPOSITORY_TOKEN)
		private readonly agreements: Pick<IAgreementRepository, 'findById' | 'lockById' | 'receivedTotals'>,
		@inject(INVESTOR_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<InvestorNumberingService, 'next'>,
		@inject(INVESTOR_LEDGER_SERVICE_TOKEN) private readonly ledger: Pick<InvestorLedgerService, 'postAccrual'>,
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN) private readonly projects: Pick<ProjectLookupService, 'projectMargin' | 'getProject'>,
		@inject(PAYMENT_SERVICE_TOKEN) private readonly payments: Pick<IPaymentService, 'payNow'>,
		@inject(INVESTOR_AUDIT_WRITER_TOKEN) private readonly audit: Pick<AuditWriter, 'recordInTx'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
	) {}

	/* ---------------------------------------------------------------- reads */

	/** Active project funds whose project is closed and that have no live settlement, with a preview. */
	async ready(): Promise<TReadySettlement[]> {
		const open = await this.settlements.listOpenProjectFunds();
		if (open.length === 0) return [];
		const received = await this.agreements.receivedTotals(open.map((row) => row.id));
		const ready: TReadySettlement[] = [];
		for (const agreement of open) {
			if (!agreement.projectId) continue;
			const project = await this.projects.projectMargin(agreement.projectId);
			if (!project || project.status !== 'closed') continue;
			const marginShareBps = agreement.marginShareBps ?? 0;
			const shareAmount = shareOf(project.margin, marginShareBps);
			const principalAmount = received.get(agreement.id) ?? 0;
			ready.push({
				agreementId: agreement.id,
				agreementCode: agreement.code,
				investorId: agreement.investorId,
				investorName: agreement.investorName,
				projectId: project.projectId,
				projectCode: project.code,
				projectTitle: project.title,
				committedAmount: agreement.committedAmount ?? 0,
				receivedAmount: principalAmount,
				marginShareBps,
				contractValue: project.contractValue,
				projectCost: project.projectCost,
				margin: project.margin,
				shareAmount,
				principalAmount,
				totalAmount: principalAmount + shareAmount,
			});
		}
		return ready;
	}

	async list(query: TSettlementListQuery): Promise<TPaginationResult<TProjectSettlementView>> {
		const page = await this.settlements.paginate(query);
		return { ...page, data: await toSettlementViews(page.data, this.projects) };
	}

	async get(id: string, tx?: TTx): Promise<TProjectSettlementView> {
		const row = await this.settlements.findRow(id, tx);
		if (!row) throw new ProfitSharingNotFoundError('settlement');
		const [view] = await toSettlementViews([row], this.projects);
		return view!;
	}

	/* --------------------------------------------------------------- writes */

	/** Drafts the settlement of an active project fund whose project is closed (snapshot of margin and principal). */
	async create(actor: TInvestorActor, agreementId: string): Promise<TProjectSettlementView> {
		const settlement = await this.transactions.run(async (tx) => {
			const agreement = await this.agreements.lockById(agreementId, tx);
			if (!agreement) throw new InvestorNotFoundError('agreement');
			if (agreement.kind !== 'project_fund' || agreement.status !== 'active' || !agreement.projectId) {
				throw new ProjectSettlementError('notActiveFund');
			}
			if (await this.settlements.findLiveByAgreement(agreement.id, tx)) throw new ProjectSettlementError('exists');
			const project = await this.projects.projectMargin(agreement.projectId);
			if (!project) throw new ProjectSettlementError('projectMissing');
			if (project.status !== 'closed') throw new ProjectSettlementError('projectNotClosed');
			const principalAmount = (await this.agreements.receivedTotals([agreement.id])).get(agreement.id) ?? 0;
			const marginShareBps = agreement.marginShareBps ?? 0;
			const shareAmount = shareOf(project.margin, marginShareBps);
			const created = await this.settlements.insert(
				{
					code: await this.numbering.next('project_fund_settlement', { tx }),
					agreementId: agreement.id,
					investorId: agreement.investorId,
					projectId: agreement.projectId,
					contractValue: project.contractValue,
					projectCost: project.projectCost,
					margin: project.margin,
					marginShareBps,
					shareAmount,
					principalAmount,
					totalAmount: principalAmount + shareAmount,
					status: 'draft',
					createdBy: actor.userId,
				},
				tx,
			);
			await this.record(actor, 'project_fund_settlement.created', created, tx, {
				agreementCode: agreement.code,
				projectCode: project.code,
				margin: project.margin,
			});
			return created;
		});
		return this.get(settlement.id);
	}

	/** Approves a draft: the share accrual (none when the share is 0). */
	async approve(actor: TInvestorActor, id: string, today: string = businessDateOf()): Promise<TProjectSettlementView> {
		await this.transactions.run(async (tx) => {
			const current = await this.settlements.lockById(id, tx);
			if (!current) throw new ProfitSharingNotFoundError('settlement');
			if (current.status !== 'draft') throw new ProjectSettlementError('notDraft');
			const agreement = await this.agreements.findById(current.agreementId, tx);
			if (!agreement || agreement.status !== 'active') throw new ProjectSettlementError('notActiveFund');
			const journalEntryId =
				current.shareAmount > 0
					? await this.ledger.postAccrual(tx, {
							organizationId: actor.organizationId,
							actorUserId: actor.userId,
							eventType: 'investor.project_share_approved',
							debitRole: 'project_fund_share_expense',
							creditRole: 'investor_project_fund',
							amount: current.shareAmount,
							entryDate: today,
							sourceType: 'project_fund_settlement',
							sourceId: current.id,
							description: `Bagian margin dana proyek ${agreement.code} (${current.code})`,
							investorId: current.investorId,
							projectId: current.projectId,
						})
					: null;
			const approved =
				(await this.settlements.update(
					current.id,
					{ status: 'approved', approvedBy: actor.userId, approvedAt: new Date(), journalEntryId },
					tx,
				)) ?? current;
			const meta = { shareAmount: current.shareAmount, totalAmount: current.totalAmount, journalEntryId };
			await this.record(actor, 'project_fund_settlement.approved', approved, tx, current.createdBy === actor.userId ? AuditWriter.selfApproved(meta) : meta);
		});
		return this.get(id);
	}

	/** Cancels a draft with a reason (an approved settlement is paid, not cancelled). */
	async cancel(actor: TInvestorActor, id: string, reason: string): Promise<TProjectSettlementView> {
		await this.transactions.run(async (tx) => {
			const current = await this.settlements.lockById(id, tx);
			if (!current) throw new ProfitSharingNotFoundError('settlement');
			if (current.status !== 'draft') throw new ProjectSettlementError('notDraft');
			const cancelled =
				(await this.settlements.update(current.id, { status: 'cancelled', cancelledAt: new Date(), cancelReason: reason }, tx)) ?? current;
			await this.record(actor, 'project_fund_settlement.cancelled', cancelled, tx, { reason });
		});
		return this.get(id);
	}

	/** Finance pays principal + share (allocation `project_fund_settlement`); the agreement completes. */
	async pay(actor: TInvestorActor, id: string, body: TInvestorPayoutBody): Promise<TProjectSettlementView> {
		await this.transactions.run(async (tx) => {
			const current = await this.settlements.lockById(id, tx);
			if (!current) throw new ProfitSharingNotFoundError('settlement');
			if (current.status !== 'approved') throw new ProjectSettlementError('notApproved');
			const payment = await this.payments.payNow(
				{ organizationId: actor.organizationId, actorUserId: actor.userId },
				{
					paymentType: 'disbursement',
					counterpartyType: 'investor',
					counterpartyId: current.investorId,
					amount: current.totalAmount,
					paymentMethod: body.paymentMethod,
					paymentDate: body.paymentDate,
					cashBankAccountId: body.cashBankAccountId,
					referenceNumber: body.referenceNumber,
					notes: `Penyelesaian dana proyek investor ${current.code}`,
				},
				[{ payableType: 'project_fund_settlement', payableId: current.id, amount: current.totalAmount }],
				tx,
			);
			await this.record(actor, 'project_fund_settlement.paid', current, tx, {
				totalAmount: current.totalAmount,
				paymentId: payment.id,
				paymentCode: payment.code,
			});
		});
		return this.get(id);
	}

	private record(
		actor: TInvestorActor,
		action:
			| 'project_fund_settlement.created'
			| 'project_fund_settlement.approved'
			| 'project_fund_settlement.cancelled'
			| 'project_fund_settlement.paid',
		settlement: TProjectFundSettlementSelect,
		tx: TTx,
		meta: Record<string, unknown>,
	): Promise<void> {
		return this.audit.recordInTx(
			{
				actor: actorOf(actor),
				action,
				targetType: 'project_fund_settlement',
				targetId: settlement.id,
				organizationId: actor.organizationId,
				meta: { code: settlement.code, ...meta },
			},
			tx,
		);
	}
}
