import type { QueryClient } from '@tanstack/react-query';
import { signOut } from '@/lib/auth-client';
import { ApiError, PORTAL_QUERY_KEY, portalStatusQueryOptions, type TPortalStatus } from '@/lib/portal-api';

/** Why the portal refused a session. */
export type TPortalDenial =
	/** The probe answered 401/403: no app role `investor`, or no live active investor row. */
	| { kind: 'not-investor' }
	/** Network failure or a server error: fail closed. */
	| { kind: 'probe-failed'; message: string };

export type TPortalEntry =
	| { kind: 'ok'; status: TPortalStatus }
	/** An investor on an untrusted device (IV-9): the email code comes first. */
	| { kind: 'verify-device'; status: TPortalStatus }
	| { kind: 'denied'; reason: TPortalDenial };

/**
 * Decides whether a signed-in session may use the portal, revoking it when not.
 *
 * @remarks
 * Mirrors the backend `investor-portal` guard through its one device-exempt
 * route, `GET /me/status`: the backend owns the "active investor" rule, the app
 * only reads the verdict. A session the portal can never serve is signed out
 * instead of leaving a cookie behind (same rule as web-employee); a failed
 * probe fails closed the same way.
 */
export async function canEnterPortal(queryClient: QueryClient): Promise<TPortalEntry> {
	let status: TPortalStatus;
	try {
		status = await queryClient.ensureQueryData(portalStatusQueryOptions);
	} catch (error) {
		await revokeSession(queryClient);
		if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
			return { kind: 'denied', reason: { kind: 'not-investor' } };
		}
		return {
			kind: 'denied',
			reason: {
				kind: 'probe-failed',
				message: error instanceof Error ? error.message : 'Portal access check failed',
			},
		};
	}
	if (!status.deviceVerified) return { kind: 'verify-device', status };
	return { kind: 'ok', status };
}

/** Drops the session and every cached portal answer; a failed call is already a revoked session. */
export async function revokeSession(queryClient: QueryClient): Promise<void> {
	try {
		await signOut();
	} catch {
		// The cookie is either already gone or unreachable; the login page retries.
	}
	queryClient.removeQueries({ queryKey: PORTAL_QUERY_KEY });
}
