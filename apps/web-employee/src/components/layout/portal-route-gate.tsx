import { Link, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { isHiddenPath } from '@/components/sidebar/portal-nav';
import { usePortalMenuFacts } from '@/lib/use-portal-menu';

/**
 * Keeps a page out of reach when its menu entry is hidden for this employee
 * (PK-10, KL 6.2): a freelancer opening `/leave` by URL sees why instead of a
 * form the backend would refuse. The backend stays the authority; this only
 * matches the screen to the menu.
 */
export function PortalRouteGate({ children }: { children: React.ReactNode }) {
	const { t } = useTranslation('employee');
	const pathname = useRouterState({ select: (state) => state.location.pathname });
	const facts = usePortalMenuFacts();
	if (facts && isHiddenPath(facts, pathname)) {
		return (
			<EmptyState
				title={t('menu.notAvailable')}
				description={t('menu.notAvailableHint')}
				bordered
				action={
					<Link to='/' className='text-primary text-sm underline-offset-4 hover:underline'>
						{t('menu.backHome')}
					</Link>
				}
			/>
		);
	}
	return <>{children}</>;
}
