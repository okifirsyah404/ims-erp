import { useLocation } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Separator } from '@ims-erp/ui/components/separator';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@ims-erp/ui/components/sidebar';
import { InvestorBottomBar } from '@/components/sidebar/investor-bottom-bar';
import { pageTitleKeyFor } from '@/components/sidebar/investor-nav';
import { InvestorSidebar } from '@/components/sidebar/investor-sidebar';
import { NavUser } from '@/components/sidebar/nav-user';

/**
 * Portal shell, same structure as web-employee's: a collapsible rail on
 * desktop, a bottom bar below `md`, a sticky header with the page title and
 * the account menu, and `<main>` padded so the bottom bar never covers content.
 */
export default function MainLayout({ children }: React.ComponentProps<'div'>) {
	const { t } = useTranslation('investor');
	const pathname = useLocation({ select: (location) => location.pathname });
	const titleKey = pageTitleKeyFor(pathname);

	return (
		<SidebarProvider>
			<div className='contents print:hidden md:block'>
				<InvestorSidebar />
			</div>
			<SidebarInset className='min-w-0'>
				<header className='sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background md:h-16 print:hidden'>
					<div className='flex items-center gap-2 px-4'>
						<SidebarTrigger className='-ml-1 hidden md:inline-flex' />
						<Separator orientation='vertical' className='mr-2 hidden data-[orientation=vertical]:h-4 md:block' />
						<h1 className='text-sm font-medium'>{t(titleKey)}</h1>
					</div>
					<div className='flex items-center gap-1 px-4'>
						<NavUser />
					</div>
				</header>
				<main className='flex flex-1 flex-col gap-4 p-4 pb-24 md:gap-6 md:p-6 md:pb-6 print:p-0'>{children}</main>
			</SidebarInset>
			<InvestorBottomBar />
		</SidebarProvider>
	);
}
