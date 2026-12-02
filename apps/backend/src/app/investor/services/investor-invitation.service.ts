import { INVITATION_SERVICE_TOKEN } from '@app/user/constants/di';
import type { InvitationService } from '@app/user/services/invitation.service';
import type { TInvestorSelect } from '@drizzle/schemas/investor.schema';
import type { AuditWriter } from '@shared/audit';
import { inject, injectable } from 'tsyringe';
import { INVESTOR_AUDIT_WRITER_TOKEN, INVESTOR_REPOSITORY_TOKEN } from '../constants/di';
import type { TInvestorInvitationView, TInvestorPortalStatus } from '../contracts/investor.contract';
import type { IInvestorRepository } from '../contracts/investor.repository.interface';
import type { TInvestorActor } from '../contracts/investor-actor';
import { InvestorInvitationError, InvestorNotFoundError, InvestorStateError } from '../errors/investor.errors';

/**
 * Investor portal invitations (ERP-0254, G19), through the user module's
 * invitation pipeline (type `investor`, no organization).
 *
 * @remarks
 * The link opens `${INVESTOR_WEB_URL}/invite/<token>`; the claim grants the
 * app role `investor` and links `investors.user_id` through the
 * `INVESTOR_CLAIM_PORT_TOKEN` facade. Sending again while an invitation is
 * pending renews its token (the old link dies).
 */
@injectable()
export class InvestorInvitationService {
	constructor(
		@inject(INVITATION_SERVICE_TOKEN)
		private readonly invitations: Pick<
			InvitationService,
			'inviteInvestor' | 'investorInvitationOf' | 'hasPendingInvestorInvitation' | 'cancel'
		>,
		@inject(INVESTOR_REPOSITORY_TOKEN) private readonly investors: Pick<IInvestorRepository, 'findById'>,
		@inject(INVESTOR_AUDIT_WRITER_TOKEN) private readonly audit: Pick<AuditWriter, 'record'>,
	) {}

	/** Sends (or renews) the invitation of an active investor without a portal login. */
	async send(actor: TInvestorActor, investorId: string): Promise<TInvestorInvitationView> {
		const investor = await this.investors.findById(investorId);
		if (!investor) throw new InvestorNotFoundError();
		if (investor.status !== 'active') throw new InvestorStateError('inactive');
		if (investor.userId) throw new InvestorInvitationError('claimed');
		const { invitation, overwritten } = await this.invitations.inviteInvestor(
			{ email: investor.email, name: investor.name },
			{ userId: actor.userId, email: actor.email, ip: actor.ip, userAgent: actor.userAgent },
		);
		await this.audit.record({
			actor: { userId: actor.userId, email: actor.email, ip: actor.ip, userAgent: actor.userAgent },
			action: 'investor.invited',
			targetType: 'investor',
			targetId: investor.id,
			organizationId: actor.organizationId,
			meta: { code: investor.code, invitationId: invitation.id, renewed: overwritten },
		});
		return toView(invitation);
	}

	/** Cancels the pending invitation of an investor. */
	async cancel(actor: TInvestorActor, investorId: string): Promise<void> {
		const investor = await this.investors.findById(investorId);
		if (!investor) throw new InvestorNotFoundError();
		const cancelled = await this.cancelPendingFor(actor, investor);
		if (!cancelled) throw new InvestorInvitationError('none');
	}

	/** Cancels the pending invitation of the investor's email, if any; returns whether one was cancelled. */
	async cancelPendingFor(actor: TInvestorActor, investor: Pick<TInvestorSelect, 'id' | 'code' | 'email'>): Promise<boolean> {
		const invitation = await this.invitations.investorInvitationOf(investor.email);
		if (!invitation || invitation.status !== 'pending') return false;
		await this.invitations.cancel(invitation.id, {
			userId: actor.userId,
			email: actor.email,
			ip: actor.ip,
			userAgent: actor.userAgent,
		});
		await this.audit.record({
			actor: { userId: actor.userId, email: actor.email, ip: actor.ip, userAgent: actor.userAgent },
			action: 'investor.invitation_cancelled',
			targetType: 'investor',
			targetId: investor.id,
			organizationId: actor.organizationId,
			meta: { code: investor.code, invitationId: invitation.id },
		});
		return true;
	}

	/** The investor's invitation for the detail screen (pending first, else the newest). */
	async view(investor: Pick<TInvestorSelect, 'email' | 'userId'>): Promise<TInvestorInvitationView | null> {
		const invitation = await this.invitations.investorInvitationOf(investor.email);
		return invitation ? toView(invitation) : null;
	}

	/** `active` with a login, `invited` with a pending invitation, else `none`. */
	async portalStatus(investor: Pick<TInvestorSelect, 'email' | 'userId'>): Promise<TInvestorPortalStatus> {
		if (investor.userId) return 'active';
		return (await this.invitations.hasPendingInvestorInvitation(investor.email)) ? 'invited' : 'none';
	}
}

function toView(invitation: { id: string; status: string; expiresAt: Date; deliveryFailed: boolean }): TInvestorInvitationView {
	return {
		id: invitation.id,
		status: invitation.status,
		expiresAt: invitation.expiresAt,
		deliveryFailed: invitation.deliveryFailed,
	};
}
