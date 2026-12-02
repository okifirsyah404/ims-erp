import { INVESTOR_PORTAL_RESOLVER_TOKEN } from '@authorization/investor-portal-resolver';
import { PASSWORD_CHANGE_LISTENER_TOKEN } from '@providers/better-auth/password-change';
import type { DependencyContainer } from 'tsyringe';
import {
	INVESTOR_DEVICE_CODE_MAILER_TOKEN,
	INVESTOR_DEVICE_SERVICE_TOKEN,
	INVESTOR_PORTAL_EXPORT_SERVICE_TOKEN,
	INVESTOR_PORTAL_REPOSITORY_TOKEN,
	INVESTOR_PORTAL_SERVICE_TOKEN,
	INVESTOR_TRUSTED_DEVICE_REPOSITORY_TOKEN,
} from './constants/di';
import { InvestorPortalRepository } from './repositories/portal.repository';
import { TrustedDeviceRepository } from './repositories/trusted-device.repository';
import { InvestorDeviceService, queueInvestorDeviceCodeMail } from './services/investor-device.service';
import { InvestorPortalExportService } from './services/investor-portal-export.service';
import { InvestorPortalService } from './services/investor-portal.service';

/**
 * Registers the investor portal (ERP-0254 part B3): its repositories and
 * services, the `investor-portal` guard's resolver, and the listener that
 * revokes an investor's trusted devices when its password changes.
 *
 * @remarks
 * The two ports leaving this part point at {@link InvestorDeviceService}:
 * `INVESTOR_PORTAL_RESOLVER_TOKEN` (`src/authorization`, the guard) and
 * `PASSWORD_CHANGE_LISTENER_TOKEN` (`src/providers/better-auth`, the Better
 * Auth hooks). Neither the guard nor the auth provider imports this module.
 */
export function registerInvestorPortal(container: DependencyContainer): void {
	container.register(INVESTOR_PORTAL_REPOSITORY_TOKEN, { useClass: InvestorPortalRepository });
	container.register(INVESTOR_TRUSTED_DEVICE_REPOSITORY_TOKEN, { useClass: TrustedDeviceRepository });
	container.register(INVESTOR_DEVICE_CODE_MAILER_TOKEN, { useValue: queueInvestorDeviceCodeMail });
	container.register(INVESTOR_DEVICE_SERVICE_TOKEN, { useClass: InvestorDeviceService });
	container.register(INVESTOR_PORTAL_SERVICE_TOKEN, { useClass: InvestorPortalService });
	container.register(INVESTOR_PORTAL_EXPORT_SERVICE_TOKEN, { useClass: InvestorPortalExportService });

	container.register(INVESTOR_PORTAL_RESOLVER_TOKEN, { useToken: INVESTOR_DEVICE_SERVICE_TOKEN });
	container.register(PASSWORD_CHANGE_LISTENER_TOKEN, { useToken: INVESTOR_DEVICE_SERVICE_TOKEN });
}
