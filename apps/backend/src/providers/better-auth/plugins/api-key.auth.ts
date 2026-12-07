import { apiKey } from '@better-auth/api-key';
import { BetterAuthPlugin } from 'better-auth';

/** Config id of the server-to-server keys used by the public website. */
export const WEBSITE_API_KEY_CONFIG_ID = 'website';

/** Config id of the machine keys own applications use for the license API (M03 stage 2). */
export const LICENSING_API_KEY_CONFIG_ID = 'licensing';

/** Config id of the personal keys every staff member may create (ADR-0034, BE-5-3). */
export const PERSONAL_API_KEY_CONFIG_ID = 'personal';

/** Prefix of a personal key; the ERP guard recognises a bearer token by it. */
export const PERSONAL_API_KEY_PREFIX = 'epk_';

/**
 * Two key configurations:
 * - `default`: user-owned keys (Better Auth defaults, unchanged).
 * - `website`: organization-owned keys for `/public/v1/*` (ADR-0011 step
 *   3b). The website server sends one on every request, so the per-key
 *   limit is per minute rather than the default 10 per day. Keys never
 *   create a session (`enableSessionForAPIKeys` stays off).
 * - `licensing`: organization-owned keys an own application sends to
 *   `/licensing/v1/*` (M03 stage 2); 120 calls per minute per key.
 * - `personal`: user-owned keys (ADR-0034, BE-5-3) that act as their creator
 *   with the creator's live roles cut down to the key scope (stored in
 *   `permissions`); 120 calls per minute per key. Expiry is "Never" or any
 *   future date, so the 1-365 day bounds are widened; the ERP service checks
 *   the date. The scope is checked by the ERP guard, not by Better Auth.
 */
export const betterAuthApiKeyPlugin: BetterAuthPlugin = apiKey([
	{ configId: 'default' },
	{
		configId: WEBSITE_API_KEY_CONFIG_ID,
		references: 'organization',
		defaultPrefix: 'ewk_',
		enableMetadata: true,
		rateLimit: { enabled: true, timeWindow: 60_000, maxRequests: 600 },
	},
	{
		configId: LICENSING_API_KEY_CONFIG_ID,
		references: 'organization',
		defaultPrefix: 'elk_',
		enableMetadata: true,
		rateLimit: { enabled: true, timeWindow: 60_000, maxRequests: 120 },
	},
	{
		configId: PERSONAL_API_KEY_CONFIG_ID,
		references: 'user',
		defaultPrefix: PERSONAL_API_KEY_PREFIX,
		enableMetadata: true,
		rateLimit: { enabled: true, timeWindow: 60_000, maxRequests: 120 },
		keyExpiration: { defaultExpiresIn: null, minExpiresIn: 0, maxExpiresIn: 36_500 },
	},
]) as BetterAuthPlugin;
