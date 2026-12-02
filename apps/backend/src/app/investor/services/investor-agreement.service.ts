import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import type { TAgreementSelect } from '@drizzle/schemas/investor.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { AuditWriter } from '@shared/audit';
import { businessDateOf } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import {
	INVESTOR_AGREEMENT_REPOSITORY_TOKEN,
	INVESTOR_AUDIT_WRITER_TOKEN,
	INVESTOR_FUND_SERVICE_TOKEN,
	INVESTOR_INSTALLMENT_REPOSITORY_TOKEN,
	INVESTOR_NUMBERING_SERVICE_TOKEN,
	INVESTOR_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TInvestorActor } from '../contracts/investor-actor';
import type {
	TAgreementActivateBody,
	TAgreementCreateBody,
	TAgreementListQuery,
	TAgreementView,
	TInstallmentView,
	TLoanTermsBody,
} from '../contracts/investor.contract';
import type {
	IAgreementRepository,
	IInvestorRepository,
	ILoanInstallmentRepository,
	TAgreementRow,
} from '../contracts/investor.repository.interface';
import { InvestorAgreementError, InvestorNotFoundError, InvestorStateError } from '../errors/investor.errors';
import { buildFlatLoanSchedule, type TLoanScheduleRow } from '../utils/loan-schedule';
import type { InvestorFundService } from './investor-fund.service';
import type { InvestorNumberingService } from './investor-numbering.service';

const actorOf = (actor: TInvestorActor) => ({ userId: actor.userId, email: actor.email, ip: actor.ip, userAgent: actor.userAgent });

/**
 * Loans and project funds (ERP-0254, IV-2, IV-4, G13, G14).
 *
 * @remarks
 * The capital agreement is created with the investor (`InvestorService`).
 * Loans and project funds start as drafts; activating one means the money
 * arrived: the fund row (`owner_entry`, received), its cash movement and
 * journal (loan → investor loan payable, project fund → investor project
 * fund) and, for a loan, the flat installment schedule — all in one
 * transaction. Only a draft can be cancelled.
 */
@injectable()
export class InvestorAgreementService {
	constructor(
		@inject(INVESTOR_AGREEMENT_REPOSITORY_TOKEN) private readonly agreements: IAgreementRepository,
		@inject(INVESTOR_INSTALLMENT_REPOSITORY_TOKEN)
		private readonly installments: Pick<ILoanInstallmentRepository, 'insertMany' | 'listByAgreement'>,
		@inject(INVESTOR_REPOSITORY_TOKEN) private readonly investors: Pick<IInvestorRepository, 'findById' | 'lockById'>,
		@inject(INVESTOR_FUND_SERVICE_TOKEN) private readonly funds: Pick<InvestorFundService, 'recordReceipt'>,
		@inject(INVESTOR_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<InvestorNumberingService, 'next'>,
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN) private readonly projects: Pick<ProjectLookupService, 'getProject'>,
		@inject(INVESTOR_AUDIT_WRITER_TOKEN) private readonly audit: Pick<AuditWriter, 'record' | 'recordInTx'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
	) {}

	/** The flat schedule of loan terms, without saving anything. */
	previewSchedule(terms: TLoanTermsBody): TLoanScheduleRow[] {
		try {
			return buildFlatLoanSchedule(terms);
		} catch (error) {
			if (error instanceof RangeError) throw new InvestorAgreementError('schedule');
			throw error;
		}
	}

	async list(query: TAgreementListQuery): Promise<TPaginationResult<TAgreementView>> {
		const page = await this.agreements.paginate(query);
		return { ...page, data: await this.views(page.data) };
	}

	async get(id: string): Promise<TAgreementView> {
		const agreement = await this.agreements.findById(id);
		if (!agreement) throw new InvestorNotFoundError('agreement');
		const investor = await this.investors.findById(agreement.investorId);
		const [view] = await this.views([{ ...agreement, investorName: investor?.name ?? '', investorCode: investor?.code ?? '' }]);
		return view!;
	}

	/** A draft loan or project fund of an active investor. */
	async create(actor: TInvestorActor, body: TAgreementCreateBody): Promise<TAgreementView> {
		const investor = await this.investors.findById(body.investorId);
		if (!investor) throw new InvestorNotFoundError();
		if (investor.status !== 'active') throw new InvestorStateError('inactive');
		let shape: Partial<TAgreementSelect>;
		if (body.kind === 'loan') {
			const schedule = this.previewSchedule(body);
			shape = {
				endsOn: schedule[schedule.length - 1]!.dueDate,
				principalAmount: body.principalAmount,
				returnType: body.returnType,
				returnRateBps: body.returnType === 'percent_per_year' ? (body.returnRateBps ?? null) : null,
				returnAmount: body.returnType === 'fixed_amount' ? (body.returnAmount ?? null) : null,
				installmentCount: body.installmentCount,
				firstDueDate: body.firstDueDate,
			};
		} else {
			if (!(await this.projects.getProject(body.projectId))) throw new InvestorAgreementError('project');
			shape = { projectId: body.projectId, committedAmount: body.committedAmount, marginShareBps: body.marginShareBps };
		}
		const agreement = await this.transactions.run(async (tx) => {
			const created = await this.agreements.insert(
				{
					code: await this.numbering.next('agreement', { date: new Date(`${body.signedOn}T12:00:00+07:00`), tx }),
					investorId: investor.id,
					kind: body.kind,
					status: 'draft',
					signedOn: body.signedOn,
					startsOn: body.signedOn,
					notes: body.notes,
					createdBy: actor.userId,
					...shape,
				},
				tx,
			);
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'investor_agreement.created',
					targetType: 'investor_agreement',
					targetId: created.id,
					organizationId: actor.organizationId,
					meta: { code: created.code, kind: created.kind, investorId: investor.id },
				},
				tx,
			);
			return created;
		});
		return this.get(agreement.id);
	}

	/**
	 * Money received for a draft loan or project fund: the agreement becomes
	 * active, the fund row and journal are written and, for a loan, the
	 * installments are generated.
	 */
	async activate(actor: TInvestorActor, id: string, body: TAgreementActivateBody): Promise<TAgreementView> {
		await this.transactions.run(async (tx) => {
			const agreement = await this.agreements.lockById(id, tx);
			if (!agreement) throw new InvestorNotFoundError('agreement');
			if (agreement.kind === 'capital') throw new InvestorAgreementError('kind');
			if (agreement.status !== 'draft') throw new InvestorAgreementError('notDraft');
			const investor = await this.investors.lockById(agreement.investorId, tx);
			if (!investor) throw new InvestorNotFoundError();
			if (investor.status !== 'active') throw new InvestorStateError('inactive');
			const amount = agreement.kind === 'loan' ? agreement.principalAmount! : agreement.committedAmount!;
			const fund = await this.funds.recordReceipt(tx, actor, {
				investorId: investor.id,
				agreementId: agreement.id,
				kind: agreement.kind,
				source: 'owner_entry',
				amount,
				effectiveDate: body.effectiveDate,
				cashBankAccountId: body.cashBankAccountId,
				proofDocumentId: body.proofDocumentId,
				note: `${agreement.code}`,
			});
			if (agreement.kind === 'loan') {
				const schedule = this.previewSchedule({
					principalAmount: agreement.principalAmount!,
					returnType: agreement.returnType!,
					returnRateBps: agreement.returnRateBps,
					returnAmount: agreement.returnAmount,
					installmentCount: agreement.installmentCount!,
					firstDueDate: agreement.firstDueDate!,
				});
				await this.installments.insertMany(
					schedule.map((row) => ({ agreementId: agreement.id, ...row, status: 'scheduled' as const })),
					tx,
				);
			}
			await this.agreements.update(
				agreement.id,
				{ status: 'active', approvedBy: actor.userId, approvedAt: new Date() },
				tx,
			);
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'investor_agreement.activated',
					targetType: 'investor_agreement',
					targetId: agreement.id,
					organizationId: actor.organizationId,
					meta: AuditWriter.selfApproved({
						code: agreement.code,
						kind: agreement.kind,
						amount,
						fundTransactionId: fund.id,
						journalEntryId: fund.journalEntryId,
					}),
				},
				tx,
			);
		});
		return this.get(id);
	}

	/** Cancels a draft (no money moved yet). */
	async cancel(actor: TInvestorActor, id: string, reason: string): Promise<TAgreementView> {
		await this.transactions.run(async (tx) => {
			const agreement = await this.agreements.lockById(id, tx);
			if (!agreement) throw new InvestorNotFoundError('agreement');
			if (agreement.status !== 'draft') throw new InvestorAgreementError('notDraft');
			await this.agreements.update(agreement.id, { status: 'cancelled', cancelledAt: new Date(), cancelReason: reason }, tx);
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'investor_agreement.cancelled',
					targetType: 'investor_agreement',
					targetId: agreement.id,
					organizationId: actor.organizationId,
					meta: { code: agreement.code, kind: agreement.kind, reason },
				},
				tx,
			);
		});
		return this.get(id);
	}

	/** The installments of a loan, with the derived `overdue` flag (never stored, G14). */
	async installmentsOf(id: string, today: string = businessDateOf()): Promise<TInstallmentView[]> {
		const agreement = await this.agreements.findById(id);
		if (!agreement) throw new InvestorNotFoundError('agreement');
		const rows = await this.installments.listByAgreement(id);
		return rows.map((row) => ({ ...row, overdue: row.status === 'scheduled' && row.dueDate < today }));
	}

	/** Adds project labels, received amounts and loan outstanding to agreement rows. */
	private async views(rows: TAgreementRow[]): Promise<TAgreementView[]> {
		const ids = rows.map((row) => row.id);
		const loanIds = rows.filter((row) => row.kind === 'loan').map((row) => row.id);
		const [received, outstanding] = await Promise.all([
			this.agreements.receivedTotals(ids),
			this.agreements.loanOutstanding(loanIds),
		]);
		const projectIds = [...new Set(rows.map((row) => row.projectId).filter((value): value is string => Boolean(value)))];
		const projects = new Map(
			await Promise.all(projectIds.map(async (projectId) => [projectId, await this.projects.getProject(projectId)] as const)),
		);
		return rows.map((row) => {
			const project = row.projectId ? projects.get(row.projectId) : null;
			return {
				...row,
				projectCode: project?.code ?? null,
				projectTitle: project?.title ?? null,
				receivedAmount: received.get(row.id) ?? 0,
				// A draft has no installments yet, so nothing is owed before the money arrives.
				outstanding: row.kind === 'loan' ? (outstanding.get(row.id) ?? 0) : null,
			};
		});
	}
}
