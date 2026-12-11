import type { SocialProviders } from 'better-auth';
import { appConfig } from '@config/providers/config';

/**
 * Builds the social provider block (ERP-0111 hardening).
 *
 * @remarks
 * Enabled only when credentials are configured; unset env vars leave Google
 * sign-in disabled rather than failing auth construction.
 *
 * `disableSignUp: true` — the ERP is invitation-only: Google may sign in an
 * existing account, never create one. An unknown email is refused by Better
 * Auth with `?error=signup_disabled` on the error callback and no
 * `auth.users` row is written. Existing-but-inactive accounts (pending
 * invitation, deactivated) are refused by the account-link hook and the
 * session login gate.
 */
export function buildSocialProviders(
	google: { clientId?: string | null; clientSecret?: string | null } | null | undefined,
): SocialProviders {
	return {
		...(google?.clientId && google?.clientSecret
			? {
					google: {
						clientId: google.clientId,
						clientSecret: google.clientSecret,
						disableSignUp: true,
					},
				}
			: {}),
	};
}

export const betterAuthSocialProviders: SocialProviders = buildSocialProviders(
	appConfig.auth.social?.google,
);

/**
 * Origins of the investor portal (apps/web-investor, ERP-0254): its dev server
 * (5175) and `WEB_INVESTOR_URL`. Trusted by Better Auth and
 * the only origins whose sign-in may open an investor-only session.
 */
export const investorPortalOrigins: string[] = [
	'http://localhost:5175',
	...(appConfig.app.investorWebUrl ? [new URL(appConfig.app.investorWebUrl).origin] : []),
].filter((origin, index, all) => all.indexOf(origin) === index);

/**
 * Trusted origins for Better Auth's origin/CSRF checks on state-changing
 * requests. The app's own URL is always trusted; the web-admin dev server is
 * included so browser logins from the Vite dev server pass validation.
 */
export const betterAuthTrustedOrigins: string[] = [
	appConfig.app.url!,
	'http://localhost:5173',
	// The employee portal: its dev server and `WEB_EMPLOYEE_URL` (same Better
	// Auth backend, own origin — without it every portal sign-in fails Better
	// Auth's origin check with "Invalid origin").
	'http://localhost:5174',
	...(appConfig.app.employeeWebUrl ? [new URL(appConfig.app.employeeWebUrl).origin] : []),
	// The customer portal's reset-password page (ERP-0022): password links
	// redirect there, so Better Auth must accept it as a callback origin.
	...(appConfig.app.portalUrl ? [new URL(appConfig.app.portalUrl).origin] : []),
	// The investor portal (ERP-0254): sign-in, change-password and the
	// reset-password redirect come from there.
	...investorPortalOrigins,
];
