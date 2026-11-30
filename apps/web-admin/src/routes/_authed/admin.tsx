import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent } from '@ims-erp/ui/components/card';
import { PageSkeleton } from '@/components/page-skeleton';
import { isOwnerRole } from '@/lib/internal-role';
import { myOrganizationsQueryOptions } from '@/lib/organization-api';
import { useIsAppAdmin } from '@/lib/use-is-app-admin';

/**
 * `/admin/*` pages the organization owner opens too: Users (OA12, ERP-0212)
 * and the Audit Log, which only the owner reads (OA8, M09-4-F1).
 */
const OWNER_PATHS = ['/admin/users', '/admin/audit'];

export const Route = createFileRoute('/_authed/admin')({
	component: AdminLayout,
});

/**
 * Guards the `/admin/*` surface for application administrators; the
 * organization owner also opens Users and the Audit Log (`OWNER_PATHS`),
 * where the actions follow the owner's grants.
 *
 * @remarks
 * Renders an in-place 403 rather than redirecting: a link sent to an
 * organization admin should say why it does not open, not silently bounce
 * them somewhere else. UX only — the backend refuses these endpoints on its
 * own, and an organization admin's own members/invitations are read through
 * the same `/admin/users` surface since K12 (M12-14).
 */
function AdminLayout() {
	const { isAppAdmin, isPending } = useIsAppAdmin();
	const { pathname } = useLocation();
	const ownerPath = OWNER_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
	const { data: myOrgs, isPending: orgsPending } = useQuery({
		...myOrganizationsQueryOptions,
		enabled: ownerPath && !isAppAdmin,
	});
	const isOwner = (myOrgs ?? []).some((org) => isOwnerRole(org.role));
	const navigate = useNavigate();
	const { t } = useTranslation(['admin', 'common']);

	// The session is already resolved by `_authed`; this avoids flashing the
	// 403 while the client-side session query settles.
	if (isPending || (ownerPath && !isAppAdmin && orgsPending)) return <PageSkeleton />;

	if (!isAppAdmin && !(ownerPath && isOwner)) {
		return (
			<Card className='mx-auto max-w-lg'>
				<CardContent className='flex flex-col items-center gap-3 py-10 text-center'>
					<h1 className='text-lg font-semibold'>{t('accessDenied.title')}</h1>
					<p className='text-sm text-muted-foreground'>
						{t('accessDenied.description')}
					</p>
					<Button variant='outline' onClick={() => void navigate({ to: '/' })}>
						{t('accessDenied.back')}
					</Button>
				</CardContent>
			</Card>
		);
	}

	return <Outlet />;
}
