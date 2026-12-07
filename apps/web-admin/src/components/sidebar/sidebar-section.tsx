import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from '@ims-erp/ui/components/collapsible';
import {
	SidebarGroup,
	SidebarGroupLabel,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarMenuSub,
	SidebarMenuSubButton,
	SidebarMenuSubItem,
} from '@ims-erp/ui/components/sidebar';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { NavKey } from '@ims-erp/locales';
import type { SidebarItem } from './sidebar-item';
import { Link, useLocation } from '@tanstack/react-router';

export default function SidebarSection({
	labelKey,
	items,
}: {
	/** Key in the `nav` namespace for the section heading. */
	labelKey: NavKey;
	items: SidebarItem[];
}) {
	const { t } = useTranslation('nav');
	const pathname = useLocation({ select: (location) => location.pathname });
	/** A group opens when it holds the current page, so its leaf is never hidden. */
	const holdsCurrent = (item: SidebarItem) =>
		(item.items ?? []).some((child) => !!child.url && child.url !== '#' && (pathname === child.url || pathname.startsWith(`${child.url}/`)));

	return (
		<SidebarGroup>
			<SidebarGroupLabel>{t(labelKey)}</SidebarGroupLabel>
			<SidebarMenu>
				{items.map((item) => {
					const title = t(item.titleKey);
					if (item.items) {
						return (
							<Collapsible
								key={item.titleKey}
								render={<SidebarMenuItem />}
								defaultOpen={item.isActive || holdsCurrent(item)}
								className='group/collapsible'
							>
								<CollapsibleTrigger
									render={<SidebarMenuButton tooltip={title} />}
								>
									{item.icon && <item.icon />}
									<span>{title}</span>
									<ChevronRight className='ml-auto transition-transform duration-200 group-data-open/collapsible:rotate-90' />
								</CollapsibleTrigger>
								<CollapsibleContent>
									<SidebarMenuSub>
										{item.items?.map((subItem) => {
											// RF-28: tooltip on desktop, a muted line under the name on a phone.
											const hint = subItem.hintKey ? t(subItem.hintKey) : undefined;
											return (
												<SidebarMenuSubItem key={subItem.titleKey}>
													<SidebarMenuSubButton
														title={hint}
														className={hint ? 'max-md:h-auto max-md:py-1.5' : undefined}
														render={
															<Link
																to={subItem.url}
																activeProps={{ 'data-active': true }}
															/>
														}
													>
														<span className='flex min-w-0 flex-col'>
															<span className='truncate'>{t(subItem.titleKey)}</span>
															{hint ? (
																<span className='text-xs whitespace-normal text-muted-foreground md:hidden'>
																	{hint}
																</span>
															) : null}
														</span>
													</SidebarMenuSubButton>
												</SidebarMenuSubItem>
											);
										})}
									</SidebarMenuSub>
								</CollapsibleContent>
							</Collapsible>
						);
					}

					return (
						<SidebarMenuItem key={item.titleKey}>
							<SidebarMenuButton
								tooltip={title}
								render={
									item.url === '#' ? undefined : (
										<Link to={item.url} activeProps={{ 'data-active': true }} />
									)
								}
							>
								{item.icon && <item.icon />}
								<span>{title}</span>
							</SidebarMenuButton>
						</SidebarMenuItem>
					);
				})}
			</SidebarMenu>
		</SidebarGroup>
	);
}
