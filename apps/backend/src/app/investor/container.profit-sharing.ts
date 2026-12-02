import type { DependencyContainer } from 'tsyringe';
import {
	INVESTOR_PROFIT_SHARING_PAYABLES_TOKEN,
	INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY_TOKEN,
	INVESTOR_PROFIT_SHARING_SERVICE_TOKEN,
	INVESTOR_PROFIT_SHARING_SETTINGS_REPOSITORY_TOKEN,
	INVESTOR_PROFIT_SHARING_SETTINGS_SERVICE_TOKEN,
	INVESTOR_REPORT_REPOSITORY_TOKEN,
	INVESTOR_REPORT_SERVICE_TOKEN,
	INVESTOR_SETTLEMENT_REPOSITORY_TOKEN,
	INVESTOR_SETTLEMENT_SERVICE_TOKEN,
} from './constants/di';
import { InvestorReportRepository } from './repositories/investor-report.repository';
import { ProfitSharingPeriodRepository } from './repositories/profit-sharing-period.repository';
import { ProfitSharingSettingsRepository } from './repositories/profit-sharing-settings.repository';
import { ProjectFundSettlementRepository } from './repositories/project-fund-settlement.repository';
import { InvestorReportService } from './services/investor-report.service';
import { ProfitSharingPayablesService } from './services/profit-sharing-payables.service';
import { ProfitSharingSettingsService } from './services/profit-sharing-settings.service';
import { ProfitSharingService } from './services/profit-sharing.service';
import { ProjectFundSettlementService } from './services/project-fund-settlement.service';

/**
 * Registers investor profit sharing (ERP-0254 part B2): settings, periods and
 * lines, project-fund settlements and the yearly reports.
 *
 * @remarks
 * Uses finance's `EXPORTED_PROFIT_SERVICE_TOKEN`, `EXPORTED_CASH_POSITION_SERVICE_TOKEN`
 * and `INVESTOR_LEDGER_SERVICE_TOKEN`, the project's `PROJECT_LOOKUP_SERVICE_TOKEN`
 * and the payment service; the core's `ExportedInvestorPayableService` and
 * `InvestorFundService.payables` read the period and settlement repositories
 * registered here.
 */
export function registerInvestorProfitSharing(container: DependencyContainer): void {
	container.register(INVESTOR_PROFIT_SHARING_SETTINGS_REPOSITORY_TOKEN, { useClass: ProfitSharingSettingsRepository });
	container.register(INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY_TOKEN, { useClass: ProfitSharingPeriodRepository });
	container.register(INVESTOR_SETTLEMENT_REPOSITORY_TOKEN, { useClass: ProjectFundSettlementRepository });
	container.register(INVESTOR_REPORT_REPOSITORY_TOKEN, { useClass: InvestorReportRepository });

	container.register(INVESTOR_PROFIT_SHARING_SETTINGS_SERVICE_TOKEN, { useClass: ProfitSharingSettingsService });
	container.register(INVESTOR_PROFIT_SHARING_SERVICE_TOKEN, { useClass: ProfitSharingService });
	container.register(INVESTOR_SETTLEMENT_SERVICE_TOKEN, { useClass: ProjectFundSettlementService });
	container.register(INVESTOR_REPORT_SERVICE_TOKEN, { useClass: InvestorReportService });
	container.register(INVESTOR_PROFIT_SHARING_PAYABLES_TOKEN, { useClass: ProfitSharingPayablesService });
}
