import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Skeleton } from '@ims-erp/ui/components/skeleton';
import { AmountRow } from '@/components/dashboard/section-card';
import { ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { ChangePasswordCard } from '@/components/profile/change-password-card';
import { ProfileCard } from '@/components/profile/profile-card';
import { portalAccountQueryOptions, portalMeQueryOptions, type TPortalMe } from '@/lib/portal-api';

/** `Bank · number · holder`, skipping what is missing. */
export function bankLine(me: Pick<TPortalMe, 'bankName' | 'bankAccountNumber' | 'bankAccountHolder'>): string {
	const parts = [me.bankName, me.bankAccountNumber, me.bankAccountHolder].filter(Boolean);
	return parts.length > 0 ? parts.join(' · ') : '—';
}

/**
 * Profil (`/profile`, opened from the header account menu): one centred column
 * of stacked cards like web-admin's `/profiles` and `/accounts` — the profile
 * card (photo, account identity), the investor's contact data (read only: the
 * owner edits it in web-admin) and the password change.
 */
export const Route = createFileRoute('/_authed/profile')({
	component: ProfilePage,
});

function ProfilePage() {
	const { t } = useTranslation('investor');
	const account = useQuery(portalAccountQueryOptions);
	const me = useQuery(portalMeQueryOptions);

	return (
		<div className='mx-auto flex w-full max-w-2xl flex-col gap-4'>
			{account.isPending ? (
				<Card size='sm'>
					<CardHeader>
						<CardTitle>{t('profile.title')}</CardTitle>
					</CardHeader>
					<CardContent className='flex gap-5'>
						<Skeleton className='size-32 rounded-md' />
						<div className='flex flex-1 flex-col gap-2'>
							<Skeleton className='h-8 w-full' />
							<Skeleton className='h-8 w-full' />
						</div>
					</CardContent>
				</Card>
			) : account.isError ? (
				<ErrorState error={account.error} size='sm' />
			) : (
				<ProfileCard account={account.data} />
			)}

			<Card size='sm'>
				<CardHeader>
					<CardTitle>{t('profile.contactTitle')}</CardTitle>
					<CardDescription>{t('profile.contactNote')}</CardDescription>
				</CardHeader>
				<CardContent>
					{me.isPending ? (
						<SectionSkeleton lines={6} />
					) : me.isError ? (
						<ErrorState error={me.error} size='sm' />
					) : (
						<dl className='grid gap-0'>
							<AmountRow label={t('profile.code')} value={me.data.code} />
							<AmountRow label={t('profile.investorName')} value={me.data.name} />
							<AmountRow label={t('profile.phone')} value={me.data.phone ?? '—'} />
							<AmountRow label={t('profile.address')} value={me.data.address ?? '—'} />
							<AmountRow label={t('profile.taxId')} value={me.data.taxId ?? '—'} />
							<AmountRow label={t('profile.bank')} value={bankLine(me.data)} />
						</dl>
					)}
				</CardContent>
			</Card>

			<ChangePasswordCard />
		</div>
	);
}
