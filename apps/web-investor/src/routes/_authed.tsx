import { createFileRoute, isRedirect, Outlet, redirect } from '@tanstack/react-router';
import MainLayout from '@/components/layout/main-layout';
import { getSession } from '@/lib/auth-client';
import { canEnterPortal } from '@/lib/portal-guard';
import { queryClient } from '@/lib/query-client';

/**
 * Authenticated shell.
 *
 * @remarks
 * 1. No session → `/login` (the original URL travels in `redirect`).
 * 2. Session, but `GET /me/status` refuses it (not an active investor) → the
 *    session is revoked and `/login?error=portal-denied` explains why.
 * 3. Active investor on an untrusted device (IV-9) → `/verify-device`, which
 *    returns to the original URL after the code is accepted.
 */
export const Route = createFileRoute('/_authed')({
	beforeLoad: async ({ location }) => {
		try {
			const { data } = await getSession();
			if (!data) {
				throw redirect({ to: '/login', search: { redirect: location.href, error: undefined } });
			}
			const entry = await canEnterPortal(queryClient);
			if (entry.kind === 'denied') {
				throw redirect({ to: '/login', search: { error: 'portal-denied', redirect: undefined } });
			}
			if (entry.kind === 'verify-device') {
				throw redirect({ to: '/verify-device', search: { redirect: location.href } });
			}
			return { session: data, investor: entry.status.investor };
		} catch (error) {
			if (isRedirect(error)) throw error;
			throw redirect({ to: '/login', search: { redirect: location.href, error: undefined } });
		}
	},
	component: () => (
		<MainLayout>
			<Outlet />
		</MainLayout>
	),
});
