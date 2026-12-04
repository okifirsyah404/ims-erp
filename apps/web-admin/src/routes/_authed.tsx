import { createFileRoute, isRedirect, redirect, Outlet } from '@tanstack/react-router';
import MainLayout from '@/components/layout/main-layout';
import { getSession } from '@/lib/auth-client';
import { i18nInstance } from '@/i18n';
import { canOpenPath } from '@/lib/route-guard';
import { queryClient } from '@/lib/query-client';
import { toast } from '@/components/toast';
import { useReloadOnAccountSwitch } from '@/lib/account-switch';
import { hasRole } from '@ims-erp/common';
import {
	employeeRecordQueryOptions,
	hasOnlyEmployeePortalRoles,
} from '@/lib/employee-portal-only';
import { myOrganizationsQueryOptions } from '@/lib/organization-api';

/**
 * Authenticated shell: redirects to /login when no valid session cookie is
 * present. Session resolution goes through Better Auth (`getSession`), so
 * the backend remains authoritative. The original URL is preserved in the
 * `redirect` search param so login can return the user to their target
 * (deep links survive session expiry).
 */
export const Route = createFileRoute('/_authed')({
	beforeLoad: async ({ location }) => {
		try {
			const { data } = await getSession();
			if (!data) {
				throw redirect({ to: '/login', search: { redirect: location.href } });
			}
			if (await belongsInEmployeePortal(data)) {
				throw redirect({ to: '/employee-portal' });
			}
			if (!(await canOpenPath(location.pathname, data, queryClient))) {
				toast.error(i18nInstance.t('access.denied', { ns: 'nav' }));
				throw redirect({ to: '/' });
			}
			return { session: data };
		} catch (error) {
			// Re-throw real redirects; network/other failures also go to login.
			if (isRedirect(error)) throw error;
			throw redirect({ to: '/login', search: { redirect: location.href } });
		}
	},
	component: AuthedShell,
});

/**
 * B-51 (rule B51-7): a technician or freelancer (no other role) who has an
 * employee record works in the employee portal, not here.
 *
 * @remarks
 * UX routing only; the backend still enforces every route with the user's
 * own permissions. A freelancer without an employee record (KL-6) cannot use
 * the employee portal, so keeps web-admin. A failed check fails open.
 */
async function belongsInEmployeePortal(session: {
	user: { id: string; role?: string | null };
}): Promise<boolean> {
	try {
		const orgs = await queryClient.ensureQueryData(myOrganizationsQueryOptions);
		const isAppAdmin = hasRole(session.user.role, 'admin');
		if (!hasOnlyEmployeePortalRoles(orgs.map((org) => org.role), isAppAdmin)) return false;
		return await queryClient.ensureQueryData(employeeRecordQueryOptions(session.user.id));
	} catch {
		return false;
	}
}

function AuthedShell() {
	// Another tab signing in as someone else (or out) must not leave this
	// page showing the previous account's data and buttons.
	useReloadOnAccountSwitch();
	return (
		<MainLayout>
			<Outlet />
		</MainLayout>
	);
}
