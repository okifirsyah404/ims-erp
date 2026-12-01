import type { BetterAuthOptions } from 'better-auth';

/**
 * Sign-in attempts allowed per client IP within one window (P7-7, NM-6,
 * L-11).
 */
export const SIGN_IN_MAX_ATTEMPTS = 10;
/** Length of the sign-in window, in SECONDS (Better Auth contract). */
export const SIGN_IN_WINDOW_SECONDS = 5 * 60;

/**
 * Better Auth rate limiting (P7-7).
 *
 * @remarks
 * - Enabled in every environment, not only production (the library default),
 *   so the limit can be tried locally.
 * - Counters live in the secondary storage (Redis, `better-auth:` prefix), so
 *   they survive a restart and are shared by every backend instance. The
 *   storage's atomic `increment` sets the TTL on the first hit, so a window is
 *   fixed from the first attempt and the client may retry once it expires.
 * - `/sign-in/*` (email, username, social) allows {@link SIGN_IN_MAX_ATTEMPTS}
 *   requests per {@link SIGN_IN_WINDOW_SECONDS} per client IP, successful or
 *   not. That leaves room for an office of ten people behind one public IP
 *   and stops password guessing. Other paths keep the library rules (sign-up,
 *   password reset, change password/email).
 * - The client IP is read from `x-forwarded-for` (single value). Behind a
 *   reverse proxy the proxy must set it; otherwise all clients share one
 *   bucket (see `docs/architecture/runbook.md`).
 * - Requests over the limit get HTTP 429 with `X-Retry-After` (seconds); the
 *   login forms show a translated "too many attempts" message.
 * - `/organization/has-permission` is not limited (M12-14-F13): the web-admin
 *   asks it once per permission it shows, about 56 times per page load, so the
 *   library's global rule (100 per 10 s per IP) refused the second page after
 *   sign-in and the UI took each refusal for "no access". It is a read of the
 *   caller's own session with nothing to guess.
 */
export const betterAuthRateLimitOptions = {
	enabled: true,
	storage: 'secondary-storage',
	customRules: {
		'/sign-in/*': { window: SIGN_IN_WINDOW_SECONDS, max: SIGN_IN_MAX_ATTEMPTS },
		'/organization/has-permission': false,
	},
} satisfies NonNullable<BetterAuthOptions['rateLimit']>;
