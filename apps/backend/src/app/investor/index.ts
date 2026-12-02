/**
 * Public entry point of the investor module (ADR-0033, ERP-0254).
 * `src/app/app.ts` mounts `.use(investorModule())`; `src/index.ts` calls
 * `registerInvestor(container)` and starts the installment reminder.
 */
import Elysia from 'elysia';
import { InvestorAdminController } from './controllers/investor-admin.controller';
import { InvestorPortalController } from './controllers/investor-portal.controller';
import { ProfitSharingController } from './controllers/profit-sharing.controller';

export * from './container';
export { registerInstallmentDueSchedule } from './queues/installment-due.queue';
export { startInstallmentDueWorker } from './queues/installment-due.worker';

/**
 * Elysia instance mounting every investor controller. The parts with their
 * own static sub-paths of `/investors` mount before the B1 admin controller,
 * whose `/investors/:id` would otherwise be the only match left for them.
 */
export function investorModule() {
	return (
		new Elysia({ name: 'investor' })
			// B2: `/investors/profit-sharing`, `/investors/project-settlements`, `/investors/reports`.
			.use(ProfitSharingController.plugin())
			// B3: `/investors/portal/v1` (investor-portal guard).
			.use(InvestorPortalController.plugin())
			// B1: `/investors` admin surface (investors, agreements, funds, payouts).
			.use(InvestorAdminController.plugin())
	);
}
