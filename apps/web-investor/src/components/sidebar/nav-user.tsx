import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { LogOut, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Avatar, AvatarFallback, AvatarImage } from '@ims-erp/ui/components/avatar';
import { Button } from '@ims-erp/ui/components/button';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from '@ims-erp/ui/components/dropdown-menu';
import { useSidebar } from '@ims-erp/ui/components/sidebar';
import { Skeleton } from '@ims-erp/ui/components/skeleton';
import { authClient } from '@/lib/auth-client';
import { portalAccountQueryOptions } from '@/lib/portal-api';
import { revokeSession } from '@/lib/portal-guard';
import LanguageSwitcher from '../language-switcher';
import ThemeSwitcher from './theme-switcher';

/** Initials for the avatar fallback; `?` for blank names. */
function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return '?';
	return (parts[0]![0]! + (parts[1]?.[0] ?? '')).toUpperCase();
}

/**
 * Account menu in the header: identity, theme, language (id/en) and sign-out,
 * the same layout as web-employee's. Identity comes from the Better Auth
 * session; the photo comes from `GET /me/account` (a presigned URL, shared
 * with the profile page so a new photo shows at once). The profile page is
 * opened from here; it is not in the sidebar.
 */
export function NavUser() {
	const { data: session, isPending } = authClient.useSession();
	const account = useQuery(portalAccountQueryOptions);
	const user = session?.user;
	const image = account.data?.image ?? null;
	const { isMobile } = useSidebar();
	const router = useRouter();
	const queryClient = useQueryClient();
	const { t } = useTranslation(['nav', 'investor']);

	async function handleSignOut() {
		await revokeSession(queryClient);
		await router.navigate({ to: '/login', search: { redirect: undefined, error: undefined } });
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						variant='ghost'
						className='h-auto p-1'
						aria-label={user?.name ?? t('user.account')}
						aria-busy={isPending || undefined}
					/>
				}
			>
				{isPending ? (
					<Skeleton className='h-8 w-8 rounded-lg motion-reduce:animate-none' />
				) : (
					<Avatar className='h-8 w-8 rounded-lg'>
						{image && <AvatarImage src={image} alt={user?.name ?? ''} />}
						<AvatarFallback className='rounded-lg'>{initials(user?.name ?? '')}</AvatarFallback>
					</Avatar>
				)}
			</DropdownMenuTrigger>
			<DropdownMenuContent
				className='w-(--anchor-width) min-w-56'
				side={isMobile ? 'bottom' : 'right'}
				align='end'
				sideOffset={4}
			>
				<DropdownMenuItem className='gap-2 p-2' onClick={() => router.navigate({ to: '/profile' })}>
					<div className='grid flex-1 text-left text-sm leading-tight'>
						<span className='truncate font-medium'>{user?.name ?? t('user.account')}</span>
						<span className='truncate text-xs'>{user?.email ?? ''}</span>
					</div>
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<ThemeSwitcher />
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<LanguageSwitcher />
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuItem onClick={() => router.navigate({ to: '/profile' })}>
						<UserRound />
						{t('investor:nav.profile')}
					</DropdownMenuItem>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuItem onClick={() => void handleSignOut()} className='text-red-600'>
					<LogOut />
					{t('user.logOut')}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
