import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { useTranslation } from 'react-i18next';
import { INVESTOR_NAV } from './investor-nav';

/**
 * Mobile navigation: the three destinations pinned within thumb reach (the
 * desktop rail is hidden below `md`); the profile is in the header account menu.
 */
export function InvestorBottomBar() {
	const { t } = useTranslation('investor');
	return (
		<nav
			aria-label={t('nav.menu')}
			className='fixed inset-x-0 bottom-0 z-20 flex border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden print:hidden'
		>
			{INVESTOR_NAV.map((item) => (
				<Link
					key={item.url}
					to={item.url}
					activeOptions={{ exact: item.url === '/' }}
					className={cn(
						'flex flex-1 flex-col items-center gap-1 py-2 text-[11px] text-muted-foreground',
						'data-[status=active]:text-primary',
					)}
					activeProps={{ 'data-status': 'active' }}
				>
					<item.icon className='size-5' />
					<span>{t(item.titleKey)}</span>
				</Link>
			))}
		</nav>
	);
}
