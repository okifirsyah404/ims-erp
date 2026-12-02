/**
 * Better Auth plugin that reports a changed password to the modules that
 * listen for it (ERP-0254, IV-9: an investor's trusted devices are revoked on
 * every password change or reset).
 *
 * @remarks
 * Covers the HTTP paths that set a password for a known user:
 * `/change-password` (the user, the user id comes back in the response) and
 * `/admin/set-user-password` (an administrator, the user id is in the body).
 * A reset through an emailed link (`/reset-password`, email OTP) is reported
 * by `emailAndPassword.onPasswordReset`, which carries the user. Only a
 * successful call is reported: a refused one returns an `APIError`.
 */
import type { BetterAuthPlugin } from 'better-auth';
import { createAuthMiddleware, isAPIError } from 'better-auth/api';
import { notifyPasswordChanged } from '../password-change';

const PASSWORD_PATHS: ReadonlySet<string> = new Set(['/change-password', '/admin/set-user-password']);

/**
 * The user whose password a finished Better Auth call changed, or null.
 *
 * @param path - Endpoint path (`/change-password`, `/admin/set-user-password`)
 * @param body - Request body
 * @param returned - What the endpoint returned (an `APIError` when refused)
 */
export function changedPasswordUserId(path: string | undefined, body: unknown, returned: unknown): string | null {
	if (!path || !PASSWORD_PATHS.has(path) || !returned || returned instanceof Error || isAPIError(returned)) return null;
	if (path === '/change-password') {
		const value = returned as { user?: { id?: unknown }; body?: { user?: { id?: unknown } } };
		const id = value.user?.id ?? value.body?.user?.id;
		return typeof id === 'string' && id ? id : null;
	}
	const userId = (body as { userId?: unknown } | null | undefined)?.userId;
	return typeof userId === 'string' && userId ? userId : null;
}

export const betterAuthPasswordChangedPlugin = {
	id: 'password-changed',
	hooks: {
		after: [
			{
				matcher(context) {
					return PASSWORD_PATHS.has(context.path ?? '');
				},
				handler: createAuthMiddleware(async (ctx) => {
					const userId = changedPasswordUserId(ctx.path, ctx.body, ctx.context.returned);
					if (userId) await notifyPasswordChanged(userId);
				}),
			},
		],
	},
} satisfies BetterAuthPlugin;
