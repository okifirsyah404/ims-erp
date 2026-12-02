import { INVESTOR_PORTAL_RESOLVER_TOKEN } from '@authorization/investor-portal-resolver';
import type { DependencyContainer } from 'tsyringe';
import {
	INVESTOR_PORTAL_ACCOUNT_SERVICE_TOKEN,
	INVESTOR_PORTAL_EXPORT_SERVICE_TOKEN,
	INVESTOR_PORTAL_REPOSITORY_TOKEN,
	INVESTOR_PORTAL_SERVICE_TOKEN,
} from './constants/di';
import { InvestorPortalRepository } from './repositories/portal.repository';
import { InvestorPortalAccountService } from './services/investor-portal-account.service';
import { InvestorPortalExportService } from './services/investor-portal-export.service';
import { InvestorPortalService } from './services/investor-portal.service';

/**
 * Registers the investor portal (ERP-0254 part B3): its repositories and
 * services, and the `investor-portal` guard's resolver.
 *
 * @remarks
 * `INVESTOR_PORTAL_RESOLVER_TOKEN` (`src/authorization`, the guard) points at
 * {@link InvestorPortalAccountService}; the guard never imports this module.
 */
export function registerInvestorPortal(container: DependencyContainer): void {
	container.register(INVESTOR_PORTAL_REPOSITORY_TOKEN, { useClass: InvestorPortalRepository });
	container.register(INVESTOR_PORTAL_ACCOUNT_SERVICE_TOKEN, { useClass: InvestorPortalAccountService });
	container.register(INVESTOR_PORTAL_SERVICE_TOKEN, { useClass: InvestorPortalService });
	container.register(INVESTOR_PORTAL_EXPORT_SERVICE_TOKEN, { useClass: InvestorPortalExportService });

	container.register(INVESTOR_PORTAL_RESOLVER_TOKEN, { useToken: INVESTOR_PORTAL_ACCOUNT_SERVICE_TOKEN });
}
