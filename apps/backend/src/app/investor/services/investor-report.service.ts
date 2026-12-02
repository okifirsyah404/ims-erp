import { EXPORTED_PROFIT_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { ExportedProfitService } from '@app/finance/services/exported-profit.service';
import type { TInvestorReportSelect } from '@drizzle/schemas/investor.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import type { AuditWriter } from '@shared/audit';
import { inject, injectable } from 'tsyringe';
import {
	INVESTOR_AUDIT_WRITER_TOKEN,
	INVESTOR_NUMBERING_SERVICE_TOKEN,
	INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY_TOKEN,
	INVESTOR_REPORT_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TInvestorActor } from '../contracts/investor-actor';
import type {
	TInvestorReportView,
	TReportCreateBody,
	TReportListQuery,
	TReportPatchBody,
} from '../contracts/profit-sharing.contract';
import type { IInvestorReportRepository, IProfitSharingPeriodRepository } from '../contracts/profit-sharing.repository.interface';
import { InvestorReportStateError, ProfitSharingNotFoundError } from '../errors/profit-sharing.errors';
import { monthsOf } from '../utils/profit-sharing-calendar';
import type { InvestorNumberingService } from './investor-numbering.service';

const actorOf = (actor: TInvestorActor) => ({ userId: actor.userId, email: actor.email, ip: actor.ip, userAgent: actor.userAgent });

/** The figures of a year (decision 11). */
type TYearFigures = { revenue: number; profitAfterTax: number; profitShared: number; missingMonths: string[] };

/**
 * The minimal yearly investor report (ERP-0254, IV-6, decision 11): a company
 * summary the owner publishes to the investor portal, not the ledger.
 *
 * @remarks
 * Revenue and profit after tax are the sums of the year's **locked** months
 * (`ExportedProfitService.closedPeriodProfit`); months not locked yet are
 * left out and listed as `missingMonths` in the create/refresh answer. Profit
 * shared is the payable amount of the approved or paid periods starting that
 * year. A draft may be edited and refreshed; publish shows it to investors,
 * withdraw hides it again (and it may be published again).
 */
@injectable()
export class InvestorReportService {
	constructor(
		@inject(INVESTOR_REPORT_REPOSITORY_TOKEN) private readonly reports: IInvestorReportRepository,
		@inject(INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY_TOKEN) private readonly periods: Pick<IProfitSharingPeriodRepository, 'sumSharedInYear'>,
		@inject(EXPORTED_PROFIT_SERVICE_TOKEN) private readonly profit: Pick<ExportedProfitService, 'closedPeriodProfit' | 'monthLockState'>,
		@inject(INVESTOR_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<InvestorNumberingService, 'next'>,
		@inject(INVESTOR_AUDIT_WRITER_TOKEN) private readonly audit: Pick<AuditWriter, 'recordInTx'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
	) {}

	list(query: TReportListQuery): Promise<TPaginationResult<TInvestorReportSelect>> {
		return this.reports.paginate(query);
	}

	async create(actor: TInvestorActor, body: TReportCreateBody): Promise<TInvestorReportView> {
		const figures = await this.figures(actor.organizationId, body.periodYear);
		const report = await this.transactions.run(async (tx) => {
			const created = await this.reports.insert(
				{
					code: await this.numbering.next('report', { tx }),
					title: body.title,
					periodYear: body.periodYear,
					revenue: figures.revenue,
					profitAfterTax: figures.profitAfterTax,
					profitShared: figures.profitShared,
					summary: body.summary,
					status: 'draft',
					createdBy: actor.userId,
				},
				tx,
			);
			await this.record(actor, 'investor_report.created', created, tx, { missingMonths: figures.missingMonths });
			return created;
		});
		return { ...report, missingMonths: figures.missingMonths };
	}

	/** Edits a draft's title/summary; `refresh` recomputes the figures. */
	async update(actor: TInvestorActor, id: string, body: TReportPatchBody): Promise<TInvestorReportView> {
		const existing = await this.reports.findById(id);
		if (!existing) throw new ProfitSharingNotFoundError('report');
		const figures = body.refresh ? await this.figures(actor.organizationId, existing.periodYear) : null;
		const report = await this.transactions.run(async (tx) => {
			const current = await this.reports.lockById(id, tx);
			if (!current) throw new ProfitSharingNotFoundError('report');
			if (current.status !== 'draft') throw new InvestorReportStateError('notDraft');
			const updated =
				(await this.reports.update(
					current.id,
					{
						...(body.title !== undefined ? { title: body.title } : {}),
						...(body.summary !== undefined ? { summary: body.summary || null } : {}),
						...(figures
							? { revenue: figures.revenue, profitAfterTax: figures.profitAfterTax, profitShared: figures.profitShared }
							: {}),
					},
					tx,
				)) ?? current;
			await this.record(actor, 'investor_report.updated', updated, tx, {
				fields: Object.keys(body).filter((key) => key !== 'refresh'),
				refreshed: !!figures,
			});
			return updated;
		});
		return figures ? { ...report, missingMonths: figures.missingMonths } : report;
	}

	async publish(actor: TInvestorActor, id: string): Promise<TInvestorReportView> {
		return this.transactions.run(async (tx) => {
			const current = await this.reports.lockById(id, tx);
			if (!current) throw new ProfitSharingNotFoundError('report');
			if (current.status === 'published') throw new InvestorReportStateError('published');
			const published =
				(await this.reports.update(current.id, { status: 'published', publishedBy: actor.userId, publishedAt: new Date() }, tx)) ?? current;
			await this.record(actor, 'investor_report.published', published, tx, { previousStatus: current.status });
			return published;
		});
	}

	async withdraw(actor: TInvestorActor, id: string): Promise<TInvestorReportView> {
		return this.transactions.run(async (tx) => {
			const current = await this.reports.lockById(id, tx);
			if (!current) throw new ProfitSharingNotFoundError('report');
			if (current.status !== 'published') throw new InvestorReportStateError('notPublished');
			const withdrawn = (await this.reports.update(current.id, { status: 'withdrawn' }, tx)) ?? current;
			await this.record(actor, 'investor_report.withdrawn', withdrawn, tx, {});
			return withdrawn;
		});
	}

	/** Revenue and profit after tax of the locked months of the year, and the profit shared that year. */
	private async figures(organizationId: string, year: number): Promise<TYearFigures> {
		let revenue = 0;
		let profitAfterTax = 0;
		const missingMonths: string[] = [];
		for (const month of monthsOf(`${year}-01-01`, `${year}-12-31`)) {
			if ((await this.profit.monthLockState(organizationId, month.year, month.month)) !== 'locked') {
				missingMonths.push(month.key);
				continue;
			}
			const profit = await this.profit.closedPeriodProfit(organizationId, month.year, month.month);
			revenue += profit.revenue;
			profitAfterTax += profit.profitAfterTax;
		}
		return { revenue, profitAfterTax, profitShared: await this.periods.sumSharedInYear(year), missingMonths };
	}

	private record(
		actor: TInvestorActor,
		action: 'investor_report.created' | 'investor_report.updated' | 'investor_report.published' | 'investor_report.withdrawn',
		report: TInvestorReportSelect,
		tx: TTx,
		meta: Record<string, unknown>,
	): Promise<void> {
		return this.audit.recordInTx(
			{
				actor: actorOf(actor),
				action,
				targetType: 'investor_report',
				targetId: report.id,
				organizationId: actor.organizationId,
				meta: { code: report.code, periodYear: report.periodYear, ...meta },
			},
			tx,
		);
	}
}
