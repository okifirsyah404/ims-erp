/**
 * Web-admin login gate (ADR-0017 §8, amended by ADR-0018).
 *
 * A session is allowed into web-admin only when the account is active
 * (ERP-0111: not a pending invitation, not deactivated, not soft-deleted) and
 * the user is an application administrator, or holds at least one
 * organization membership with an internal organization role. Portal-only
 * users (`investor`/`customer` app roles, or no membership at all) are
 * rejected.
 *
 * The internal role set is the organization catalog (`erpRoleNames`). The
 * investor and customer roles are no longer organization roles, so they can
 * never count as internal.
 */
import { erpRoleNames } from '@ims-erp/common';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from './admin-ac';

const INTERNAL_ROLES: ReadonlySet<string> = new Set(erpRoleNames);

/**
 * True when a comma-joined organization `member.role` holds an internal role.
 *
 * @param memberRole - Raw `member.role` value, may hold several roles
 */
export function hasInternalOrgRole(memberRole: string | null | undefined): boolean {
	if (!memberRole) return false;
	return memberRole
		.split(',')
		.map((r) => r.trim())
		.some((r) => INTERNAL_ROLES.has(r));
}

/**
 * Decides whether a user may hold a web-admin session.
 *
 * @param input.userRole - Raw `user.role` (app roles, comma-joined)
 * @param input.memberRoles - Every `member.role` value of the user
 * @returns true when the session is allowed
 */
export function isWebAdminAllowed(input: {
	userRole: string | null | undefined;
	memberRoles: readonly (string | null | undefined)[];
}): boolean {
	if (hasAppRole(input.userRole, GLOBAL_ADMIN_ROLE)) return true;
	return input.memberRoles.some((role) => hasInternalOrgRole(role));
}

/**
 * Error codes the login gate returns; also the web `/login?error=` values.
 *
 * @remarks
 * PH-MASUK (OA14): a deactivated account and an invitation that was not
 * claimed yet get different codes, so the sign-in form can tell the user
 * what to do (contact the owner, or finish the invitation from the email).
 */
export const ACCOUNT_DEACTIVATED = 'ACCOUNT_DEACTIVATED';
export const INVITATION_PENDING = 'INVITATION_PENDING';
export const WEB_ADMIN_ACCESS_DENIED = 'WEB_ADMIN_ACCESS_DENIED';

export type TAccountDenial = typeof ACCOUNT_DEACTIVATED | typeof INVITATION_PENDING;
export type TWebAdminDenial = TAccountDenial | typeof WEB_ADMIN_ACCESS_DENIED;

/**
 * Why an `auth.users` row may not sign in (ERP-0111 hardening, PH-MASUK).
 *
 * @remarks
 * `pending` = pre-created by an invitation that was not claimed yet (the
 * claim sets `active` before it opens the first session) →
 * {@link INVITATION_PENDING}. `deactivated`, a soft-deleted row, a missing
 * row or any other status → {@link ACCOUNT_DEACTIVATED}. A `null` status is
 * treated as `active` (rows written before the column).
 *
 * @returns `null` when the account may sign in, otherwise the denial code
 */
export function accountDenial(input: {
	status: string | null | undefined;
	deletedAt: Date | string | null | undefined;
}): TAccountDenial | null {
	const status = input.status ?? 'active';
	if (status === 'active' && !input.deletedAt) return null;
	if (status === 'pending' && !input.deletedAt) return INVITATION_PENDING;
	return ACCOUNT_DEACTIVATED;
}

/**
 * Whether an `auth.users` row may sign in at all (ERP-0111 hardening).
 *
 * @see {@link accountDenial} for the reason when it may not
 */
export function isAccountActive(input: {
	status: string | null | undefined;
	deletedAt: Date | string | null | undefined;
}): boolean {
	return accountDenial(input) === null;
}

/**
 * The origin a browser request came from: `Origin`, else the origin of
 * `Referer`; null when neither is a URL.
 */
export function requestOrigin(headers: Headers | undefined): string | null {
	const raw = headers?.get('origin') ?? headers?.get('referer') ?? null;
	if (!raw || raw === 'null') return null;
	try {
		return new URL(raw).origin;
	} catch {
		return null;
	}
}

/**
 * Whether a session refused by the web-admin gate may still be opened for the
 * investor portal (ERP-0254, decision 13).
 *
 * @remarks
 * Only a sign-in coming from the investor portal's origin, by an active
 * account holding the app role `investor`. The session gets no organization;
 * web-admin keeps refusing it on every request (`sessionGuard` re-runs the
 * gate) and web-employee refuses the `investor` app role. The portal guard
 * then requires a live, active investor row and a trusted device.
 *
 * @param input.origin - {@link requestOrigin} of the sign-in request
 * @param input.investorOrigins - Origins of web-investor (configured URL, dev server)
 */
export function isInvestorPortalSignIn(input: {
	origin: string | null;
	investorOrigins: readonly string[];
	userRole: string | null | undefined;
	status: string | null | undefined;
	deletedAt: Date | string | null | undefined;
}): boolean {
	if (!input.origin || !input.investorOrigins.includes(input.origin)) return false;
	if (!hasAppRole(input.userRole, 'investor')) return false;
	return accountDenial(input) === null;
}

/**
 * Full web-admin session decision: account state first, then the role gate.
 *
 * @returns `null` when allowed, otherwise the denial code
 */
export function webAdminDenial(input: {
	userRole: string | null | undefined;
	memberRoles: readonly (string | null | undefined)[];
	status: string | null | undefined;
	deletedAt: Date | string | null | undefined;
}): TWebAdminDenial | null {
	const account = accountDenial(input);
	if (account) return account;
	return isWebAdminAllowed(input) ? null : WEB_ADMIN_ACCESS_DENIED;
}
