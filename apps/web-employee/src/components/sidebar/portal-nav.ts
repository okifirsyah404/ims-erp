import {
	Banknote,
	CalendarCheck,
	CalendarClock,
	CalendarOff,
	ClipboardList,
	FileText,
	FolderKanban,
	HandCoins,
	House,
	NotebookPen,
	Timer,
	PenLine,
	ReceiptText,
	Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { NavKey } from '@ims-erp/locales';

/**
 * Portal navigation, shaped like web-admin's `navSections`.
 *
 * @remarks
 * Same `{ labelKey, items }` structure and the same `SidebarGroup` rendering, so
 * the rail reads identically in both apps. Differences are content only: no
 * permission flags (the portal guard already proved an employee record) and no
 * notifications entry (the header bell is the inbox).
 *
 * `phase` keeps a destination hidden until its page exists: a rail entry with no
 * route is a 404 waiting to be clicked.
 */
export type TPortalNavItem = {
	titleKey: NavKey;
	url: string;
	icon?: LucideIcon;
	/** Rendered in the mobile bottom bar. */
	mobile?: boolean;
	phase: 'a' | 'b' | 'c';
	/** PK-10 (KL 6.2): who sees the entry; absent means everyone. */
	show?: (facts: TPortalMenuFacts) => boolean;
};

/**
 * What the menu depends on (PK-10, KL 6.2, KL-10), from the portal context,
 * the caller's projects and advances.
 */
export type TPortalMenuFacts = {
	freelance: boolean;
	/** An open task in an active project (KL-10). */
	hasActiveTask: boolean;
	/** A project where the caller is PIC or holds a live task. */
	hasProjects: boolean;
	/** An advance that is not settled or cancelled (KL-10). */
	hasOpenAdvance: boolean;
};

const employeeOnly = (facts: TPortalMenuFacts) => !facts.freelance;

export type TPortalNavSection = {
	labelKey: NavKey;
	items: TPortalNavItem[];
};

/** Phases whose pages exist in this build. */
const SHIPPED: TPortalNavItem['phase'][] = ['a', 'b', 'c'];

export const portalNavSections: TPortalNavSection[] = [
	{
		labelKey: 'section.dashboard',
		items: [
			{ titleKey: 'item.dashboard', url: '/', icon: House, mobile: true, phase: 'a' },
		],
	},
	{
		labelKey: 'section.hr',
		items: [
			{ titleKey: 'item.attendance', url: '/attendance', icon: CalendarCheck, mobile: true, phase: 'a' },
			{ titleKey: 'item.schedule', url: '/schedule', icon: CalendarClock, phase: 'a', show: employeeOnly },
			{ titleKey: 'item.leave', url: '/leave', icon: CalendarOff, phase: 'a', show: employeeOnly },
			{ titleKey: 'item.overtime', url: '/overtime', icon: Timer, phase: 'a', show: employeeOnly },
			{ titleKey: 'item.hrTasks', url: '/tasks', icon: ClipboardList, mobile: true, phase: 'a' },
			// B-44 (LK-1): the daily work report, for every employee. Filed every
			// day, so it takes leave's place in the mobile bottom bar.
			{ titleKey: 'item.workReports', url: '/reports', icon: NotebookPen, mobile: true, phase: 'a' },
		],
	},
	{
		labelKey: 'section.projects',
		items: [
			{
				titleKey: 'item.projects',
				url: '/projects',
				icon: FolderKanban,
				phase: 'b',
				show: (facts) => facts.hasProjects,
			},
			// PH-PORTAL (RO6): own cash advances; PK-10 (KL-10) shows the entry to
			// employees with an active project task or an open advance.
			{
				titleKey: 'item.advances',
				url: '/advances',
				icon: Banknote,
				phase: 'b',
				show: (facts) => facts.hasActiveTask || facts.hasOpenAdvance,
			},
			// M09-19 (BP-1 b): travel costs the employee paid themself, for
			// anyone with a project (a finished task still counts).
			{
				titleKey: 'item.claims',
				url: '/claims',
				icon: ReceiptText,
				phase: 'b',
				show: (facts) => facts.hasProjects || facts.hasActiveTask,
			},
		],
	},
	{
		labelKey: 'section.documents',
		items: [
			{ titleKey: 'item.files', url: '/documents', icon: FileText, phase: 'c' },
			{ titleKey: 'item.signatures', url: '/signature', icon: PenLine, phase: 'c' },
		],
	},
	{
		labelKey: 'section.account',
		items: [
			// Payroll only: the employee's own profile is reached from the
			// account menu in the header (`NavUser`), not from the rail.
			{ titleKey: 'item.payroll', url: '/payslips', icon: Wallet, phase: 'c', show: employeeOnly },
			// M09-18 (KL-4): a freelancer's wages and whether they are paid.
			// PK-10 shows it to freelancers only (placement / employment type).
			{
				titleKey: 'item.freelanceWages',
				url: '/wages',
				icon: HandCoins,
				phase: 'c',
				show: (facts) => facts.freelance,
			},
		],
	},
];

/** The destinations the current build serves (empty sections dropped). */
export const liveNavSections: TPortalNavSection[] = portalNavSections
	.map((section) => ({
		...section,
		items: section.items.filter((item) => SHIPPED.includes(item.phase)),
	}))
	.filter((section) => section.items.length > 0);

/** Flat list, for the mobile bar and the route guard. */
export const liveNavItems: TPortalNavItem[] = liveNavSections.flatMap((section) => section.items);

/**
 * The menu one employee sees (PK-10, KL 6.2). Without the facts yet, the
 * conditional entries stay hidden, so nothing appears and then vanishes.
 */
export function portalMenu(facts: TPortalMenuFacts | null): TPortalNavSection[] {
	return liveNavSections
		.map((section) => ({
			...section,
			items: section.items.filter((item) => !item.show || (facts !== null && item.show(facts))),
		}))
		.filter((section) => section.items.length > 0);
}

/**
 * Whether a path belongs to an entry this employee may not open (PK-10): a
 * freelancer typing `/leave`, for example. Unknown paths are not refused here.
 */
export function isHiddenPath(facts: TPortalMenuFacts, pathname: string): boolean {
	const item = liveNavItems.find((entry) => entry.url !== '/' && (pathname === entry.url || pathname.startsWith(`${entry.url}/`)));
	return Boolean(item?.show && !item.show(facts));
}


