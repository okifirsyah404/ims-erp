import { Link } from '@tanstack/react-router';
import { ChartNoAxesCombined } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
	Sidebar,
	SidebarContent,
	SidebarGroup,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarRail,
} from '@ims-erp/ui/components/sidebar';
import { INVESTOR_NAV } from './investor-nav';

/**
 * Desktop rail: the same `Sidebar` shell as web-employee, with the portal name
 * in the header (an investor has no organization to switch).
 */
export function InvestorSidebar(props: React.ComponentProps<typeof Sidebar>) {
	const { t } = useTranslation('investor');
	return (
		<Sidebar collapsible='icon' {...props}>
			<SidebarHeader>
				<SidebarMenu>
					<SidebarMenuItem>
						<SidebarMenuButton size='lg' render={<Link to='/' />}>
							<div className='flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground'>
								<ChartNoAxesCombined className='size-4' />
							</div>
							<div className='grid flex-1 text-left text-sm leading-tight'>
								<span className='truncate font-medium'>Entragate</span>
								<span className='truncate text-xs text-muted-foreground'>{t('app.name')}</span>
							</div>
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarHeader>
			<SidebarContent>
				<SidebarGroup>
					<SidebarGroupLabel>{t('nav.section')}</SidebarGroupLabel>
					<SidebarMenu>
						{INVESTOR_NAV.map((item) => (
							<SidebarMenuItem key={item.url}>
								<SidebarMenuButton
									tooltip={t(item.titleKey)}
									render={
										<Link
											to={item.url}
											activeOptions={{ exact: item.url === '/' }}
											activeProps={{ 'data-active': true }}
										/>
									}
								>
									<item.icon />
									<span>{t(item.titleKey)}</span>
								</SidebarMenuButton>
							</SidebarMenuItem>
						))}
					</SidebarMenu>
				</SidebarGroup>
			</SidebarContent>
			<SidebarRail />
		</Sidebar>
	);
}
