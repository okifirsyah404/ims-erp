import { isWebAdminSessionAllowed } from '@providers/better-auth/options/session.auth';
import { ErpAuthError, type ErpContext } from './elysia-auth';

/**
 * Record-level policy: the caller must pass the web-admin login gate (an
 * internal organization role, an active account).
 *
 * @remarks
 * Used where a membership alone is not enough (ADR-0034, BE-5-3): customer and
 * investor portal users never get API keys. The ERP guard does not re-check
 * the gate on every route; this policy does, for the routes that need it.
 *
 * @throws {ErpAuthError} 403 when the caller is not staff
 */
export async function requireStaff({ erp }: { erp: ErpContext }): Promise<void> {
	if (!(await isWebAdminSessionAllowed(erp.session.user.id))) {
		throw new ErpAuthError(403, 'Web-admin access requires an internal organization role');
	}
}
