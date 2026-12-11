import type { TInviteEmailPayload } from '../contracts/invitation-mailer.gateway.interface';

/** The base URLs a claim link can point at (the `app` config block). */
export type TInvitationLinkConfig = {
	url?: string | null;
	webUrl?: string | null;
	investorWebUrl?: string | null;
};

/**
 * The claim link of an invitation email.
 *
 * @remarks
 * Staff invitations open the admin web app (`WEB_ADMIN_URL`, falling back to
 * `APP_URL` for single-origin deploys). ERP-0254 (G19): an investor
 * invitation opens the investor portal, `${WEB_INVESTOR_URL}/invite/<token>`;
 * web-admin refuses investor tokens and web-investor refuses the others.
 */
export function invitationClaimUrl(
	type: TInviteEmailPayload['type'],
	token: string,
	config: TInvitationLinkConfig,
): string {
	const base = type === 'investor' ? (config.investorWebUrl ?? '') : (config.webUrl ?? config.url ?? '');
	return `${base.replace(/\/+$/, '')}/invite/${token}`;
}
