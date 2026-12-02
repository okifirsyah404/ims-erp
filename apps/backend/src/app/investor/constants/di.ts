/**
 * DI tokens of the investor module (ADR-0033, ERP-0254).
 *
 * @remarks
 * Every token carries `InjectionToken<T>`. Part B1 (core) owns the tokens
 * below; profit sharing (B2, `container.profit-sharing.ts`) and the portal
 * (B3, `container.portal.ts`) append their own sections at the end of this
 * file and register them from their `register*` functions.
 */
import type { AuditWriter } from '@shared/audit';
import type { InjectionToken } from 'tsyringe';
import type { IExportedInvestorPayableService } from '../contracts/investor-payable.contract';
import type {
	IAgreementRepository,
	IFundTransactionRepository,
	IInvestorRepository,
	ILoanInstallmentRepository,
} from '../contracts/investor.repository.interface';
import type { InvestorCodeNumberingRepository } from '../repositories/code-numbering.repository';
import type { ExportedInvestorAccountService } from '../services/exported-investor-account.service';
import type { InvestorAgreementService } from '../services/investor-agreement.service';
import type { InvestorFundService } from '../services/investor-fund.service';
import type { InvestorInvitationService } from '../services/investor-invitation.service';
import type { InvestorNotificationService, TInvestorDecisionMailer } from '../services/investor-notification.service';
import type { InvestorNumberingService } from '../services/investor-numbering.service';
import type { InvestorPaymentService } from '../services/investor-payment.service';
import type { InvestorService } from '../services/investor.service';

/* ------------------------------------------------------------- repositories */

export const INVESTOR_CODE_NUMBERING_REPOSITORY_TOKEN: InjectionToken<InvestorCodeNumberingRepository> = Symbol(
	'INVESTOR_CODE_NUMBERING_REPOSITORY',
);
export const INVESTOR_REPOSITORY_TOKEN: InjectionToken<IInvestorRepository> = Symbol('INVESTOR_REPOSITORY');
export const INVESTOR_AGREEMENT_REPOSITORY_TOKEN: InjectionToken<IAgreementRepository> = Symbol(
	'INVESTOR_AGREEMENT_REPOSITORY',
);
export const INVESTOR_FUND_REPOSITORY_TOKEN: InjectionToken<IFundTransactionRepository> = Symbol(
	'INVESTOR_FUND_REPOSITORY',
);
export const INVESTOR_INSTALLMENT_REPOSITORY_TOKEN: InjectionToken<ILoanInstallmentRepository> = Symbol(
	'INVESTOR_INSTALLMENT_REPOSITORY',
);

/* ----------------------------------------------------------------- services */

/** This module's audit writer (approvals use `recordInTx`). */
export const INVESTOR_AUDIT_WRITER_TOKEN: InjectionToken<AuditWriter> = Symbol('INVESTOR_AUDIT_WRITER');
export const INVESTOR_NUMBERING_SERVICE_TOKEN: InjectionToken<InvestorNumberingService> = Symbol(
	'INVESTOR_NUMBERING_SERVICE',
);
export const INVESTOR_SERVICE_TOKEN: InjectionToken<InvestorService> = Symbol('INVESTOR_SERVICE');
export const INVESTOR_AGREEMENT_SERVICE_TOKEN: InjectionToken<InvestorAgreementService> = Symbol(
	'INVESTOR_AGREEMENT_SERVICE',
);
/** Owner entries, decisions and the portal request methods B3 calls. */
export const INVESTOR_FUND_SERVICE_TOKEN: InjectionToken<InvestorFundService> = Symbol('INVESTOR_FUND_SERVICE');
/** Finance pays withdrawals and installments through `PaymentService.payNow`. */
export const INVESTOR_PAYMENT_SERVICE_TOKEN: InjectionToken<InvestorPaymentService> = Symbol(
	'INVESTOR_PAYMENT_SERVICE',
);
export const INVESTOR_INVITATION_SERVICE_TOKEN: InjectionToken<InvestorInvitationService> = Symbol(
	'INVESTOR_INVITATION_SERVICE',
);
/** Sends one decision email to an investor (the queue mailer; tests pass a double). */
export const INVESTOR_DECISION_MAILER_TOKEN: InjectionToken<TInvestorDecisionMailer> = Symbol('INVESTOR_DECISION_MAILER');
/** In-app notices to owners/finance and decision emails to investors. */
export const INVESTOR_NOTIFICATION_SERVICE_TOKEN: InjectionToken<InvestorNotificationService> = Symbol(
	'INVESTOR_NOTIFICATION_SERVICE',
);

/* --------------------------------------------------- published to other modules */

/** Repository-only facade the payment module validates and stamps investor payouts with. */
export const EXPORTED_INVESTOR_PAYABLE_SERVICE_TOKEN: InjectionToken<IExportedInvestorPayableService> = Symbol(
	'EXPORTED_INVESTOR_PAYABLE_SERVICE',
);
/** Repository-only facade the user module links a claimed portal login with. */
export const EXPORTED_INVESTOR_ACCOUNT_SERVICE_TOKEN: InjectionToken<ExportedInvestorAccountService> = Symbol(
	'EXPORTED_INVESTOR_ACCOUNT_SERVICE',
);

/* -------------------------------------------- B2 profit sharing tokens go here */

export const INVESTOR_PROFIT_SHARING_SETTINGS_REPOSITORY_TOKEN: InjectionToken<
	import('../contracts/profit-sharing.repository.interface').IProfitSharingSettingsRepository
> = Symbol('INVESTOR_PROFIT_SHARING_SETTINGS_REPOSITORY');
export const INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY_TOKEN: InjectionToken<
	import('../contracts/profit-sharing.repository.interface').IProfitSharingPeriodRepository
> = Symbol('INVESTOR_PROFIT_SHARING_PERIOD_REPOSITORY');
export const INVESTOR_SETTLEMENT_REPOSITORY_TOKEN: InjectionToken<
	import('../contracts/profit-sharing.repository.interface').IProjectFundSettlementRepository
> = Symbol('INVESTOR_SETTLEMENT_REPOSITORY');
export const INVESTOR_REPORT_REPOSITORY_TOKEN: InjectionToken<
	import('../contracts/profit-sharing.repository.interface').IInvestorReportRepository
> = Symbol('INVESTOR_REPORT_REPOSITORY');
export const INVESTOR_PROFIT_SHARING_SETTINGS_SERVICE_TOKEN: InjectionToken<
	import('../services/profit-sharing-settings.service').ProfitSharingSettingsService
> = Symbol('INVESTOR_PROFIT_SHARING_SETTINGS_SERVICE');
/** Periods (calculate, approve, publish, cancel) and the payment of their lines. */
export const INVESTOR_PROFIT_SHARING_SERVICE_TOKEN: InjectionToken<
	import('../services/profit-sharing.service').ProfitSharingService
> = Symbol('INVESTOR_PROFIT_SHARING_SERVICE');
export const INVESTOR_SETTLEMENT_SERVICE_TOKEN: InjectionToken<
	import('../services/project-fund-settlement.service').ProjectFundSettlementService
> = Symbol('INVESTOR_SETTLEMENT_SERVICE');
export const INVESTOR_REPORT_SERVICE_TOKEN: InjectionToken<import('../services/investor-report.service').InvestorReportService> =
	Symbol('INVESTOR_REPORT_SERVICE');
/** Pending profit-share lines and approved settlements for `GET /investors/payables` (B1's `InvestorFundService.payables`). */
export const INVESTOR_PROFIT_SHARING_PAYABLES_TOKEN: InjectionToken<
	import('../services/profit-sharing-payables.service').ProfitSharingPayablesService
> = Symbol('INVESTOR_PROFIT_SHARING_PAYABLES');

/* ---------------------------------------------------- B3 portal tokens go here */

/** Reads of the investor portal (one investor, or what the owner published). */
export const INVESTOR_PORTAL_REPOSITORY_TOKEN: InjectionToken<
	import('../contracts/portal.repository.interface').IInvestorPortalRepository
> = Symbol('INVESTOR_PORTAL_REPOSITORY');
/** `investor.trusted_devices` (IV-9). */
export const INVESTOR_TRUSTED_DEVICE_REPOSITORY_TOKEN: InjectionToken<
	import('../contracts/portal.repository.interface').ITrustedDeviceRepository
> = Symbol('INVESTOR_TRUSTED_DEVICE_REPOSITORY');
/** Sends the 8-digit device code (the queue mailer; tests pass a double). */
export const INVESTOR_DEVICE_CODE_MAILER_TOKEN: InjectionToken<
	import('../services/investor-device.service').TInvestorDeviceCodeMailer
> = Symbol('INVESTOR_DEVICE_CODE_MAILER');
/** Device challenge/verify, the guard resolver and the password-change listener. */
export const INVESTOR_DEVICE_SERVICE_TOKEN: InjectionToken<import('../services/investor-device.service').InvestorDeviceService> =
	Symbol('INVESTOR_DEVICE_SERVICE');
export const INVESTOR_PORTAL_SERVICE_TOKEN: InjectionToken<import('../services/investor-portal.service').InvestorPortalService> =
	Symbol('INVESTOR_PORTAL_SERVICE');
export const INVESTOR_PORTAL_EXPORT_SERVICE_TOKEN: InjectionToken<
	import('../services/investor-portal-export.service').InvestorPortalExportService
> = Symbol('INVESTOR_PORTAL_EXPORT_SERVICE');
