import { FileText, HandCoins, LayoutDashboard, UserRound, type LucideIcon } from 'lucide-react';

export type TInvestorNavItem = {
	/** An `investor` namespace key without interpolation, resolved at render. */
	titleKey: 'nav.dashboard' | 'nav.requests' | 'nav.reports' | 'nav.profile';
	url: '/' | '/requests' | '/reports' | '/profile';
	icon: LucideIcon;
};

/**
 * The investor portal menu (decision 19): four destinations, the same for
 * every investor, so there is no per-user filtering as in web-employee.
 */
export const INVESTOR_NAV: readonly TInvestorNavItem[] = [
	{ titleKey: 'nav.dashboard', url: '/', icon: LayoutDashboard },
	{ titleKey: 'nav.requests', url: '/requests', icon: HandCoins },
	{ titleKey: 'nav.reports', url: '/reports', icon: FileText },
	{ titleKey: 'nav.profile', url: '/profile', icon: UserRound },
];

/** The menu entry a pathname belongs to (for the header title). */
export function navItemFor(pathname: string): TInvestorNavItem {
	const match = INVESTOR_NAV.filter((item) => item.url !== '/' && pathname.startsWith(item.url))[0];
	return match ?? INVESTOR_NAV[0]!;
}
