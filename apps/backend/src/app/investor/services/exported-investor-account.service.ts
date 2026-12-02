import type { IInvestorClaimPort } from '@app/user/contracts/investor-claim.port';
import { pinoLogger } from '@providers/logger/logger';
import { inject, injectable } from 'tsyringe';
import { INVESTOR_REPOSITORY_TOKEN } from '../constants/di';
import type { IInvestorRepository } from '../contracts/investor.repository.interface';

/**
 * The investor side of the portal invitation claim (ERP-0254, G19),
 * registered as the user module's `INVESTOR_CLAIM_PORT_TOKEN`.
 *
 * @remarks
 * Repository-only, so the user module's `InvitationService` can depend on it
 * while `InvestorInvitationService` depends on `InvitationService`, without a
 * DI cycle. B3 may add read methods the portal guard needs (e.g. the live
 * investor of a login) here.
 */
@injectable()
export class ExportedInvestorAccountService implements IInvestorClaimPort {
	constructor(@inject(INVESTOR_REPOSITORY_TOKEN) private readonly investors: Pick<IInvestorRepository, 'findByEmail' | 'update'>) {}

	async prefill(email: string): Promise<{ phone: string | null } | null> {
		const investor = await this.investors.findByEmail(email);
		return investor ? { phone: investor.phone ?? null } : null;
	}

	/** Sets `investors.user_id`; an investor already linked to another login is left alone. */
	async linkUser(email: string, userId: string): Promise<void> {
		const investor = await this.investors.findByEmail(email);
		if (!investor) {
			pinoLogger.warn({ userId }, '[investor] claimed investor invitation has no investor row');
			return;
		}
		if (investor.userId && investor.userId !== userId) {
			pinoLogger.warn({ investorId: investor.id, userId }, '[investor] investor already linked to another login');
			return;
		}
		await this.investors.update(investor.id, { userId });
	}
}
