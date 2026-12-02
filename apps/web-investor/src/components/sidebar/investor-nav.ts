import { FileText, HandCoins, LayoutDashboard, type LucideIcon } from 'lucide-react';

export type TInvestorNavItem = {
	/** An `investor` namespace key without interpolation, resolved at render. */
	titleKey: 'nav.dashboard' | 'nav.requests' | 'nav.reports';
	url: '/' | '/requests' | '/reports';
	icon: LucideIcon;
};

/**
 * The investor portal menu (decision 19): three destinations, the same for
 * every investor, so there is no per-user filtering as in web-employee. The
 * profile is opened from the account menu in the header (ERP-0256), like
 * web-admin.
 */
export const INVESTOR_NAV: readonly TInvestorNavItem[] = [
	{ titleKey: 'nav.dashboard', url: '/', icon: LayoutDashboard },
	{ titleKey: 'nav.requests', url: '/requests', icon: HandCoins },
	{ titleKey: 'nav.reports', url: '/reports', icon: FileText },
];

/** The header title of a pathname: a menu entry, or the profile page. */
export type TInvestorPageTitleKey = TInvestorNavItem['titleKey'] | 'nav.profile';

/** The menu entry a pathname belongs to (for the header title). */
export function navItemFor(pathname: string): TInvestorNavItem {
	const match = INVESTOR_NAV.filter((item) => item.url !== '/' && pathname.startsWith(item.url))[0];
	return match ?? INVESTOR_NAV[0]!;
}

/** The header title key of a pathname; `/profile` is not a menu entry but has its own title. */
export function pageTitleKeyFor(pathname: string): TInvestorPageTitleKey {
	return pathname.startsWith('/profile') ? 'nav.profile' : navItemFor(pathname).titleKey;
}
