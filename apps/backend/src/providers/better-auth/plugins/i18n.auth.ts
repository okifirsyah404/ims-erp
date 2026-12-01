import { i18n, locales } from '@better-auth/i18n';
import { en, id } from '@ims-erp/locales';

type TApiKey = keyof typeof en.api;

/**
 * Better Auth's username plugin error codes and the `api` keys that word
 * them (M12-11). `@better-auth/i18n` ships none of these in its `id` bundle,
 * so a wrong username answered in English on an Indonesian screen. The
 * plugin's `EMAIL_NOT_VERIFIED` is already in the built-in bundles.
 */
export const USERNAME_ERROR_KEYS = {
	INVALID_USERNAME_OR_PASSWORD: 'auth.username.invalidCredentials',
	USERNAME_IS_ALREADY_TAKEN: 'auth.username.taken',
	USERNAME_TOO_SHORT: 'auth.username.tooShort',
	USERNAME_TOO_LONG: 'auth.username.tooLong',
	INVALID_USERNAME: 'auth.username.invalid',
	INVALID_DISPLAY_USERNAME: 'auth.username.invalidDisplay',
	USERNAME_IS_IMMUTABLE: 'auth.username.immutable',
	UNEXPECTED_ERROR: 'auth.username.unexpected',
} as const satisfies Record<string, TApiKey>;

/** The username error messages of one language, keyed by error code. */
export function usernameErrorMessages(api: Record<TApiKey, string>): Record<keyof typeof USERNAME_ERROR_KEYS, string> {
	return Object.fromEntries(
		Object.entries(USERNAME_ERROR_KEYS).map(([code, key]) => [code, api[key]]),
	) as Record<keyof typeof USERNAME_ERROR_KEYS, string>;
}

/**
 * Translates Better Auth's own error messages (invalid credentials,
 * expired invitation, ...) at the source, keyed off the request's
 * `Accept-Language` header.
 *
 * The web-admin sends that header from its active i18next language, so a
 * language switch is reflected in backend errors without the client ever
 * matching on English strings. `en` is the default/fallback locale, keeping
 * non-localised callers (tests, curl, cron) on English. The username plugin's
 * codes come from the `api` bundles, which the locale parity test keeps in
 * step.
 */
export const AUTH_TRANSLATIONS = {
	en: { ...locales.en, ...usernameErrorMessages(en.api) },
	id: { ...locales.id, ...usernameErrorMessages(id.api) },
};

export const betterAuthI18nPlugin = i18n({
	translations: AUTH_TRANSLATIONS,
	detection: ['header'],
	defaultLocale: 'en',
});
