import type { BetterAuthOptions } from 'better-auth';
import { APIError } from 'better-auth/api';
import { translateForRequest } from '@providers/i18n/translator';
import { ACCOUNT_DEACTIVATED, accountDenial } from '../ac/login-gate';

type AccountCreateBefore = NonNullable<
	NonNullable<
		NonNullable<NonNullable<BetterAuthOptions['databaseHooks']>['account']>['create']
	>['before']
>;

type TAccountOwner = {
	status: string | null;
	deletedAt: Date | string | null;
};

/**
 * Refuses to attach a social login (Google) to an account that is not active
 * (ERP-0111 hardening).
 *
 * @remarks
 * An invitation pre-creates the user with `emailVerified: true` and
 * `status: 'pending'`, so Better Auth's implicit linking would otherwise bind
 * the invitee's Google account to the row before the invitation is claimed
 * (the session login gate then refuses the session, but the link would stay).
 * The `credential` account is exempt: the claim itself writes the password
 * while the row is still `pending`.
 *
 * The thrown error carries `INVITATION_PENDING` or `ACCOUNT_DEACTIVATED`
 * (PH-MASUK), which Better Auth's OAuth callback forwards as `?error=<code>`
 * to the error callback URL. A missing owner is refused as deactivated
 * (sign-up is disabled for social providers, so a social account is never
 * created together with a new user).
 *
 * @param loadOwner - Reads the owning user's status (Drizzle in production,
 * a fake in tests)
 */
export function socialAccountLinkGuard(
	loadOwner: (userId: string) => Promise<TAccountOwner | null>,
): AccountCreateBefore {
	return async (account, context) => {
		if (account.providerId === 'credential') return;
		const owner = await loadOwner(account.userId);
		const denial = owner ? accountDenial(owner) : ACCOUNT_DEACTIVATED;
		if (!denial) return;
		const headers = (context as { headers?: Headers } | null | undefined)?.headers;
		throw new APIError('FORBIDDEN', {
			code: denial,
			message: translateForRequest(
				denial === ACCOUNT_DEACTIVATED ? 'auth.accountDeactivated' : 'auth.invitationPending',
				headers,
			),
		});
	};
}
