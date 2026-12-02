import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import { inject, injectable } from 'tsyringe';
import { INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY_TOKEN, INVESTOR_SETTLEMENT_REPOSITORY_TOKEN } from '../constants/di';
import type { TProfitShareLineRow, TProjectSettlementView } from '../contracts/profit-sharing.contract';
import type { IProfitSharingPeriodRepository, IProjectFundSettlementRepository } from '../contracts/profit-sharing.repository.interface';
import { toSettlementViews } from '../utils/settlement-view';

/**
 * The profit-sharing part of Finance's payables (`GET /investors/payables`,
 * ERP-0254 part B2): pending lines of approved periods and approved
 * project-fund settlements. `InvestorFundService.payables` (part B1) merges
 * them with the withdrawals and installments. Repository reads only.
 */
@injectable()
export class ProfitSharingPayablesService {
	constructor(
		@inject(INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY_TOKEN) private readonly periods: Pick<IProfitSharingPeriodRepository, 'listPayableLines'>,
		@inject(INVESTOR_SETTLEMENT_REPOSITORY_TOKEN) private readonly settlements: Pick<IProjectFundSettlementRepository, 'listApproved'>,
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN) private readonly projects: Pick<ProjectLookupService, 'getProject'>,
	) {}

	profitShares(): Promise<TProfitShareLineRow[]> {
		return this.periods.listPayableLines();
	}

	async settlementsToPay(): Promise<TProjectSettlementView[]> {
		return toSettlementViews(await this.settlements.listApproved(), this.projects);
	}
}
