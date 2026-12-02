/**
 * Shape of the invite email input handed to the mailer port.
 */
export type TInviteEmailPayload = {
	to: string;
	name: string | null;
	/** Raw single-use token; only ever lives in the email body/link. */
	token: string;
	/**
	 * Invitation kind — selects the template (app vs organization) and the
	 * claim app: `investor` links to `${INVESTOR_WEB_URL}/invite/<token>`
	 * (ERP-0254, G19), the others to the admin web app.
	 */
	type: 'app' | 'org' | 'investor';
	organizationName: string | null;
	roleName: string | null;
	expiresAt: Date;
};

/**
 * Outbound mailer port. Logger-backed in development; SMTP drops in later
 * without touching callers. Must never throw into the invitation flow —
 * implementations report failures via `deliveryFailed` handling upstream.
 */
export interface IInvitationMailer {
	sendInvite(payload: TInviteEmailPayload): Promise<void>;
}
