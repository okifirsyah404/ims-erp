import type { TClaimTarget } from '@/lib/portal-api';

/** Username rule of Better Auth's username plugin (the backend re-checks it). */
export const USERNAME_RE = /^[a-zA-Z0-9_]+$/;

/**
 * Why web-investor refuses to render a claim form for a resolved token.
 *
 * @remarks
 * Decision 12: web-investor claims only `investor` invitations; app and
 * organization invitations belong to web-admin (which in turn refuses investor
 * tokens). Refusing here keeps an employee from creating credentials through
 * the wrong app.
 */
export function claimTargetProblem(target: Pick<TClaimTarget, 'type'>): 'not-investor' | null {
	return target.type === 'investor' ? null : 'not-investor';
}

/** Why the claim form cannot be submitted yet. */
export type TClaimFormProblem = 'username' | 'password' | 'phone';

/** Local checks before the claim call; the first failing field wins. */
export function claimFormProblem(input: { username: string; password: string; phone: string }): TClaimFormProblem | null {
	if (input.username.length < 3 || input.username.length > 30 || !USERNAME_RE.test(input.username)) return 'username';
	if (input.password.length < 8) return 'password';
	if (!input.phone) return 'phone';
	return null;
}
