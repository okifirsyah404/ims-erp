import { createAuthClient } from 'better-auth/react';
import { usernameClient } from 'better-auth/client/plugins';
import { currentLanguage } from '@/i18n';
import { API_URL } from '@/lib/api-url';

/**
 * Better Auth client of the investor portal.
 *
 * @remarks
 * Only the username plugin is mirrored: an investor signs in with an email or a
 * username plus a password (decision 13). No organization or admin plugin, the
 * portal never switches organizations or manages users.
 */
export const authClient = createAuthClient({
	baseURL: API_URL,
	basePath: '/api/auth',
	fetchOptions: {
		credentials: 'include',
		onRequest: (context) => {
			// Better Auth's i18n plugin reads Accept-Language; resolved per request
			// so a language switch applies to the very next call.
			context.headers.set('Accept-Language', currentLanguage());
		},
	},
	plugins: [usernameClient()],
});

export const { signOut, getSession } = authClient;

/** Requests a password-reset email; `redirectTo` is the reset page URL. */
export const requestPasswordReset = authClient.requestPasswordReset;
/** Sets a new password using the token from the reset link. */
export const resetPassword = authClient.resetPassword;
