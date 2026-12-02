import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AmountRow, SectionCard } from '@/components/dashboard/section-card';
import { ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { ChangePasswordCard } from '@/components/profile/change-password-card';
import { TrustedDevicesCard } from '@/components/profile/trusted-devices-card';
import { portalMeQueryOptions, type TPortalMe } from '@/lib/portal-api';

/** `Bank · number · holder`, skipping what is missing. */
export function bankLine(me: Pick<TPortalMe, 'bankName' | 'bankAccountNumber' | 'bankAccountHolder'>): string {
	const parts = [me.bankName, me.bankAccountNumber, me.bankAccountHolder].filter(Boolean);
	return parts.length > 0 ? parts.join(' · ') : '—';
}

/**
 * Profil (`/profile`): contact data read only (the owner edits it in
 * web-admin), password change, and trusted devices with revoke.
 */
export const Route = createFileRoute('/_authed/profile')({
	component: ProfilePage,
});

function ProfilePage() {
	const { t } = useTranslation('investor');
	const me = useQuery(portalMeQueryOptions);

	return (
		<div className='flex flex-col gap-4 md:gap-6'>
			<h2 className='text-2xl font-semibold tracking-tight'>{t('nav.profile')}</h2>
			<div className='grid gap-4 lg:grid-cols-2 lg:items-start'>
				<SectionCard title={t('profile.contactTitle')} description={t('profile.contactNote')}>
					{me.isPending ? (
						<SectionSkeleton lines={6} />
					) : me.isError ? (
						<ErrorState error={me.error} size='sm' />
					) : (
						<dl className='grid gap-0'>
							<AmountRow label={t('profile.code')} value={me.data.code} />
							<AmountRow label={t('profile.name')} value={me.data.name} />
							<AmountRow label={t('profile.email')} value={me.data.email} />
							<AmountRow label={t('profile.phone')} value={me.data.phone ?? '—'} />
							<AmountRow label={t('profile.address')} value={me.data.address ?? '—'} />
							<AmountRow label={t('profile.taxId')} value={me.data.taxId ?? '—'} />
							<AmountRow label={t('profile.bank')} value={bankLine(me.data)} />
						</dl>
					)}
				</SectionCard>
				<div className='flex flex-col gap-4'>
					<ChangePasswordCard />
					<TrustedDevicesCard />
				</div>
			</div>
		</div>
	);
}
