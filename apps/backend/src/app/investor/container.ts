import { AUDIT_SERVICE_TOKEN } from '@app/audit/constants/di';
import type { AuditService } from '@app/audit/services/audit.service';
import { INVESTOR_CLAIM_PORT_TOKEN } from '@app/user/constants/di';
import { AuditWriter } from '@shared/audit';
import type { DependencyContainer } from 'tsyringe';
import {
	EXPORTED_INVESTOR_ACCOUNT_SERVICE_TOKEN,
	EXPORTED_INVESTOR_PAYABLE_SERVICE_TOKEN,
	INVESTOR_AGREEMENT_REPOSITORY_TOKEN,
	INVESTOR_AGREEMENT_SERVICE_TOKEN,
	INVESTOR_AUDIT_WRITER_TOKEN,
	INVESTOR_CODE_NUMBERING_REPOSITORY_TOKEN,
	INVESTOR_DECISION_MAILER_TOKEN,
	INVESTOR_FUND_REPOSITORY_TOKEN,
	INVESTOR_FUND_SERVICE_TOKEN,
	INVESTOR_INSTALLMENT_REPOSITORY_TOKEN,
	INVESTOR_INVITATION_SERVICE_TOKEN,
	INVESTOR_NOTIFICATION_SERVICE_TOKEN,
	INVESTOR_NUMBERING_SERVICE_TOKEN,
	INVESTOR_PAYMENT_SERVICE_TOKEN,
	INVESTOR_REPOSITORY_TOKEN,
	INVESTOR_SERVICE_TOKEN,
} from './constants/di';
import { AgreementRepository } from './repositories/agreement.repository';
import { InvestorCodeNumberingRepository } from './repositories/code-numbering.repository';
import { FundTransactionRepository } from './repositories/fund-transaction.repository';
import { InvestorRepository } from './repositories/investor.repository';
import { LoanInstallmentRepository } from './repositories/loan-installment.repository';
import { ExportedInvestorAccountService } from './services/exported-investor-account.service';
import { ExportedInvestorPayableService } from './services/exported-investor-payable.service';
import { InvestorAgreementService } from './services/investor-agreement.service';
import { InvestorFundService } from './services/investor-fund.service';
import { InvestorInvitationService } from './services/investor-invitation.service';
import { InvestorNotificationService, queueInvestorDecisionMail } from './services/investor-notification.service';
import { InvestorNumberingService } from './services/investor-numbering.service';
import { InvestorPaymentService } from './services/investor-payment.service';
import { InvestorService } from './services/investor.service';
import { registerInvestorPortal } from './container.portal';
import { registerInvestorProfitSharing } from './container.profit-sharing';

export * from './constants/di';

/**
 * Registers the investor core (ERP-0254 part B1, ADR-0033): investors,
 * agreements, fund transactions, loan installments, payouts, invitations and
 * notices, plus the facades other modules use.
 *
 * @remarks
 * Two facades leave this module: `EXPORTED_INVESTOR_PAYABLE_SERVICE_TOKEN`
 * (payment validates and stamps investor payouts) and the user module's
 * `INVESTOR_CLAIM_PORT_TOKEN` (an investor invitation claim links the login).
 * Both are repository-only, so `PaymentService` / `InvitationService` never
 * form a cycle with the investor services. Resolution is lazy (controllers
 * resolve in `plugin()`), so the call order in `src/index.ts` only needs this
 * before `createApp()`.
 */
export function registerInvestorCore(container: DependencyContainer): void {
	container.register(INVESTOR_AUDIT_WRITER_TOKEN, {
		useFactory: (c) => new AuditWriter(c.resolve<AuditService>(AUDIT_SERVICE_TOKEN)),
	});
	container.register(INVESTOR_CODE_NUMBERING_REPOSITORY_TOKEN, { useClass: InvestorCodeNumberingRepository });
	container.register(INVESTOR_NUMBERING_SERVICE_TOKEN, { useClass: InvestorNumberingService });

	container.register(INVESTOR_REPOSITORY_TOKEN, { useClass: InvestorRepository });
	container.register(INVESTOR_AGREEMENT_REPOSITORY_TOKEN, { useClass: AgreementRepository });
	container.register(INVESTOR_FUND_REPOSITORY_TOKEN, { useClass: FundTransactionRepository });
	container.register(INVESTOR_INSTALLMENT_REPOSITORY_TOKEN, { useClass: LoanInstallmentRepository });

	container.register(INVESTOR_DECISION_MAILER_TOKEN, { useValue: queueInvestorDecisionMail });
	container.register(INVESTOR_NOTIFICATION_SERVICE_TOKEN, { useClass: InvestorNotificationService });
	container.register(INVESTOR_INVITATION_SERVICE_TOKEN, { useClass: InvestorInvitationService });
	container.register(INVESTOR_FUND_SERVICE_TOKEN, { useClass: InvestorFundService });
	container.register(INVESTOR_AGREEMENT_SERVICE_TOKEN, { useClass: InvestorAgreementService });
	container.register(INVESTOR_SERVICE_TOKEN, { useClass: InvestorService });
	container.register(INVESTOR_PAYMENT_SERVICE_TOKEN, { useClass: InvestorPaymentService });

	// Published facades (repository-only).
	container.register(EXPORTED_INVESTOR_PAYABLE_SERVICE_TOKEN, { useClass: ExportedInvestorPayableService });
	container.register(EXPORTED_INVESTOR_ACCOUNT_SERVICE_TOKEN, { useClass: ExportedInvestorAccountService });
	container.register(INVESTOR_CLAIM_PORT_TOKEN, { useClass: ExportedInvestorAccountService });
}

/**
 * Registers the whole investor module. Each part plugs in with one call:
 * the core here, profit sharing (B2) and the portal (B3) below.
 */
export function registerInvestor(container: DependencyContainer): void {
	registerInvestorCore(container);
	registerInvestorProfitSharing(container);
	registerInvestorPortal(container);
}
