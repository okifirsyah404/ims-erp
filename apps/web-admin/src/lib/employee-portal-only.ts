import { parseRoleList } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { API_URL } from './api-url';
import { fetchOrNetworkError } from '@/lib/network-error';

/**
 * Organization roles whose work lives in the employee portal (B-51, rule
 * B51-7, decision K-B51-2).
 */
const EMPLOYEE_PORTAL_ROLES: ReadonlySet<string> = new Set(['technician', 'freelancer']);

/**
 * Employee portal address for the "use the employee portal" page.
 *
 * @remarks
 * `VITE_EMPLOYEE_PORTAL_URL` when set, else the portal's dev server.
 */
export const EMPLOYEE_PORTAL_URL: string =
	import.meta.env.VITE_EMPLOYEE_PORTAL_URL ?? 'http://localhost:5174';

/**
 * True when every organization role of the user (the base `member` role
 * aside) is technician or freelancer, so the user may belong in the employee
 * portal instead of web-admin.
 *
 * @remarks
 * An application admin, or anyone holding another role too (for example a
 * project manager who is also a technician), keeps web-admin.
 *
 * @param memberRoles - Raw comma-joined `member.role` values of the user
 * @param isAppAdmin - Whether the user holds the application admin role
 */
export function hasOnlyEmployeePortalRoles(
	memberRoles: readonly string[],
	isAppAdmin: boolean,
): boolean {
	if (isAppAdmin) return false;
	const roles = memberRoles.flatMap((role) => parseRoleList(role)).filter((role) => role !== 'member');
	return roles.length > 0 && roles.every((role) => EMPLOYEE_PORTAL_ROLES.has(role));
}

/**
 * Whether the signed-in user has an employee record in the active
 * organization, asked through the employee portal's own context route.
 *
 * @remarks
 * 200 means a live employee record. Any refusal (403: no employee record,
 * KL-6 freelancers such as the developers) means no. Network errors throw, so
 * the caller can fail open into web-admin, where the backend still enforces
 * every route.
 */
export async function hasEmployeeRecord(): Promise<boolean> {
	const response = await fetchOrNetworkError(`${API_URL}/human-resources/me/context`, {
		credentials: 'include',
	});
	if (response.ok) return true;
	if (response.status === 401 || response.status === 403 || response.status === 404) return false;
	throw new Error(`Employee context check failed: ${response.status}`);
}

/** Cached {@link hasEmployeeRecord} per user. */
export function employeeRecordQueryOptions(userId: string) {
	return queryOptions({
		queryKey: ['employee-record', userId] as const,
		staleTime: 5 * 60 * 1000,
		queryFn: hasEmployeeRecord,
	});
}
