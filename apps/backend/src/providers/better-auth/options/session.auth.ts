import type { BetterAuthOptions } from 'better-auth';
import { APIError } from 'better-auth/api';
import { drizzleDB } from '../../../../drizzle/db';
import { members, users } from '../../../../drizzle/schemas/auth.schema';
import { customers } from '../../../../drizzle/schemas/customer.schema';
import { and, asc, eq, isNull } from 'drizzle-orm';
import {
	ACCOUNT_DEACTIVATED,
	INVITATION_PENDING,
	WEB_ADMIN_ACCESS_DENIED,
	hasInternalOrgRole,
	isInvestorPortalSignIn,
	requestOrigin,
	webAdminDenial,
} from '../ac/login-gate';
import { translateForRequest } from '@providers/i18n/translator';
import { PORTAL_SIGNIN_HEADER, PORTAL_SIGNIN_NONCE } from '../portal-signin';
import { investorPortalOrigins } from './social-providers.auth';

type SessionCreateBefore = NonNullable<
	NonNullable<
		NonNullable<BetterAuthOptions['databaseHooks']>['session']
	>['create']
>['before'];

/**
 * Loads every membership of a user and applies the web-admin login gate
 * (ADR-0017 §8, amended by ADR-0018).
 *
 * @remarks
 * Shared by the login hook below and by `sessionGuard`, so sessions created
 * before the gate existed are rejected on their next request too.
 *
 * @param userId - The user whose session is being created or checked
 * @returns The membership rows (organization id and role) of the user
 */
export async function loadMembershipsForGate(userId: string) {
	return drizzleDB
		.select({
			organizationId: members.organizationId,
			role: members.role,
			createdAt: members.createdAt,
		})
		.from(members)
		.where(eq(members.userId, userId))
		.orderBy(asc(members.createdAt));
}

/**
 * The creator of a personal API key, as the ERP guard needs it (ADR-0034,
 * BE-5-3): the full user row (to stand in for a session user) and every
 * membership with its id and roles, read live on each request.
 *
 * @remarks
 * `null` when the creator may not use the web admin any more: banned,
 * deactivated, deleted, a pending invitation, or no internal organization
 * role (customer and investor portal users). This is the same gate a
 * session passes, so a demoted or departed employee's key stops working.
 *
 * @param userId - `auth.apikeys.reference_id` of the key
 */
export async function loadApiKeyActor(userId: string) {
	const [user] = await drizzleDB.select().from(users).where(eq(users.id, userId)).limit(1);
	if (!user || user.banned) return null;
	const memberships = await drizzleDB
		.select({ id: members.id, organizationId: members.organizationId, role: members.role })
		.from(members)
		.where(eq(members.userId, userId))
		.orderBy(asc(members.createdAt));
	const denial = webAdminDenial({
		userRole: user.role,
		memberRoles: memberships.map((m) => m.role),
		status: user.status,
		deletedAt: user.deletedAt,
	});
	return denial ? null : { user, memberships };
}

/** Translation key per gate denial code (`api` namespace). */
const DENIAL_MESSAGE_KEY = {
	[ACCOUNT_DEACTIVATED]: 'auth.accountDeactivated',
	[INVITATION_PENDING]: 'auth.invitationPending',
	[WEB_ADMIN_ACCESS_DENIED]: 'auth.webAdminAccessDenied',
} as const;

/**
 * Rejects a session for an inactive account (pending invitation,
 * deactivated, soft-deleted — ERP-0111) or for a user who is neither an
 * application admin nor a holder of an internal organization role.
 *
 * @remarks
 * The error carries a `code`: Better Auth's OAuth callback turns a coded
 * `APIError` into `?error=<code>` on the error callback URL (otherwise the
 * browser lands on a raw JSON error at the API origin), and the password
 * form receives it as `error.code`.
 *
 * @param userId - The user to check
 * @param headers - Request headers, for the message language
 * @throws {APIError} FORBIDDEN with `ACCOUNT_DEACTIVATED`, `INVITATION_PENDING` or
 * `WEB_ADMIN_ACCESS_DENIED`
 */
export async function assertWebAdminAllowed(
	userId: string,
	headers?: Headers,
): Promise<void> {
	const [user] = await drizzleDB
		.select({ role: users.role, status: users.status, deletedAt: users.deletedAt })
		.from(users)
		.where(eq(users.id, userId))
		.limit(1);
	const memberships = await loadMembershipsForGate(userId);
	const denial = webAdminDenial({
		userRole: user?.role,
		memberRoles: memberships.map((m) => m.role),
		// A missing row is never a valid account.
		status: user ? user.status : 'missing',
		deletedAt: user?.deletedAt,
	});
	if (denial) {
		throw new APIError('FORBIDDEN', {
			code: denial,
			message: translateForRequest(DENIAL_MESSAGE_KEY[denial], headers),
		});
	}
}

/**
 * Boolean form of {@link assertWebAdminAllowed} for the per-request guard.
 *
 * @param userId - The authenticated user
 * @returns Whether the user still passes the web-admin login gate
 */
export async function isWebAdminSessionAllowed(userId: string): Promise<boolean> {
	return assertWebAdminAllowed(userId).then(
		() => true,
		(error: unknown) => {
			if (error instanceof APIError) return false;
			throw error;
		},
	);
}

/**
 * Whether this session is the customer portal's own sign-in (ERP-0022,
 * ADR-0022): the request carries the portal module's per-process nonce and the
 * user holds an active portal identity. Such a session is for `/portal/v1`
 * only; it never gets an organization, and `sessionGuard` / `erpGuard` keep
 * refusing it on every web-admin route through the login gate.
 */
/** Headers of the Better Auth endpoint context, when there is a request. */
function requestHeaders(context: unknown): Headers | undefined {
	const request = context as { headers?: Headers; request?: Request } | null | undefined;
	return request?.headers ?? request?.request?.headers;
}

async function isPortalSignIn(userId: string, context: unknown): Promise<boolean> {
	const headers = requestHeaders(context);
	if (headers?.get(PORTAL_SIGNIN_HEADER) !== PORTAL_SIGNIN_NONCE) return false;
	const [identity] = await drizzleDB
		.select({ id: customers.id })
		.from(customers)
		.where(
			and(
				eq(customers.userId, userId),
				eq(customers.portalStatus, 'active'),
				isNull(customers.deletedAt),
			),
		)
		.limit(1);
	return !!identity;
}

/**
 * Whether a session the web-admin gate refused is an investor signing in on
 * the investor portal (ERP-0254, decision 13; see {@link isInvestorPortalSignIn}).
 */
async function isInvestorSignIn(userId: string, context: unknown): Promise<boolean> {
	const headers = requestHeaders(context);
	const origin = requestOrigin(headers);
	if (!origin || !investorPortalOrigins.includes(origin)) return false;
	const [user] = await drizzleDB
		.select({ role: users.role, status: users.status, deletedAt: users.deletedAt })
		.from(users)
		.where(eq(users.id, userId))
		.limit(1);
	if (!user) return false;
	return isInvestorPortalSignIn({
		origin,
		investorOrigins: investorPortalOrigins,
		userRole: user.role,
		status: user.status,
		deletedAt: user.deletedAt,
	});
}

/**
 * Login gate and default organization on session creation.
 *
 * @remarks
 * Runs in `session.create.before` (ADR-0017 §8-9; the portal exception is
 * ADR-0022):
 * - Rejects the session when the gate is closed (throws FORBIDDEN).
 * - When no organization is active, selects the first membership with an
 *   internal organization role. Memberships without one are never chosen.
 *
 * Returning `{ data }` overrides the session row before it is persisted.
 * Existing sessions keep their stored value.
 */
export const sessionAutoActivateOrganizationHook: SessionCreateBefore = async (
	session,
	context,
) => {
	// The customer portal's sign-in passes the gate, without an organization.
	if (await isPortalSignIn(session.userId, context)) return;
	try {
		await assertWebAdminAllowed(session.userId, requestHeaders(context));
	} catch (error) {
		// ERP-0254: an investor-only login signing in on the investor portal
		// gets a session without an organization. Account denials (pending,
		// deactivated) still refuse it; web-admin keeps refusing the session
		// per request, and the portal guard checks the investor row.
		const denial = error instanceof APIError ? (error.body as { code?: string } | undefined)?.code : undefined;
		if (denial === WEB_ADMIN_ACCESS_DENIED && (await isInvestorSignIn(session.userId, context))) return;
		throw error;
	}
	if (session.activeOrganizationId) return;
	const memberships = await loadMembershipsForGate(session.userId);
	const internal = memberships.find((m) => hasInternalOrgRole(m.role));
	if (!internal) return;
	return {
		data: { ...session, activeOrganizationId: internal.organizationId },
	};
};

/**
 * Every live staff membership (ADR-0034, BE-6-1): user id and roles of
 * members whose account is active, not banned and not deleted. Callers decide
 * who holds a permission from the roles; the web-admin gate is applied per
 * user by {@link webAdminDenial}.
 */
export async function loadStaffMemberRoles(): Promise<{ userId: string; role: string }[]> {
	const rows = await drizzleDB
		.select({ userId: members.userId, role: members.role, userRole: users.role, status: users.status, deletedAt: users.deletedAt, banned: users.banned })
		.from(members)
		.innerJoin(users, eq(users.id, members.userId));
	return rows
		.filter((row) => !row.banned && !webAdminDenial({ userRole: row.userRole, memberRoles: [row.role], status: row.status, deletedAt: row.deletedAt }))
		.map((row) => ({ userId: row.userId, role: row.role }));
}
