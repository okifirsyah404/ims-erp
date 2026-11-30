/**
 * Better Auth plugin that answers a password sign-in for an invitation that
 * was not claimed yet with its own message (PH-MASUK, OA14).
 *
 * @remarks
 * An invitation pre-creates the user with `status: 'pending'` and no
 * password (`createPendingUser`), so without this hook the sign-in fails as
 * "invalid email or password" and the invitee does not know that the
 * invitation email is the way in. The hook runs before the credential check
 * on `/sign-in/email` and on `/sign-in/username` when the identifier is an
 * email (the `email-identifier` plugin accepts both); a pending user has no
 * username, so a plain username never matches one.
 *
 * Accepted trade-off (owner decision OA14): the answer tells whoever types
 * the email that an unclaimed invitation exists for it. Active, deactivated
 * and unknown accounts are untouched here: they still go through the
 * password check, and a deactivated account is refused by the session login
 * gate only after a correct password.
 */
import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { translateForRequest } from '@providers/i18n/translator';
import { INVITATION_PENDING } from '../ac/login-gate';

/** Sign-in endpoints whose identifier may be an email address. */
const SIGN_IN_PATHS: ReadonlySet<string> = new Set(['/sign-in/email', '/sign-in/username']);

/**
 * The email a sign-in request identifies the user by, or `null`.
 *
 * @param body - Request body of `/sign-in/email` or `/sign-in/username`
 */
export function signInEmail(body: unknown): string | null {
	const value = body as { email?: unknown; username?: unknown } | null | undefined;
	const raw = typeof value?.email === 'string' ? value.email : value?.username;
	if (typeof raw !== 'string' || !raw.includes('@')) return null;
	return raw.trim().toLowerCase();
}

export const betterAuthPendingInvitationPlugin = {
	id: 'pending-invitation',
	hooks: {
		before: [
			{
				matcher(context) {
					return SIGN_IN_PATHS.has(context.path ?? '');
				},
				handler: createAuthMiddleware(async (ctx) => {
					const email = signInEmail(ctx.body);
					if (!email) return;
					const user = await ctx.context.adapter.findOne<{
						status?: string | null;
						deletedAt?: Date | null;
					}>({
						model: 'user',
						where: [{ field: 'email', value: email }],
					});
					if (user?.status !== 'pending' || user.deletedAt) return;
					throw new APIError('FORBIDDEN', {
						code: INVITATION_PENDING,
						message: translateForRequest('auth.invitationPending', ctx.headers),
					});
				}),
			},
		],
	},
} satisfies BetterAuthPlugin;
