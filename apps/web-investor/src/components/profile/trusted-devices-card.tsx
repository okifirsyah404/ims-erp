import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { MonitorSmartphone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ims-erp/ui/components/button';
import { useConfirm } from '@/components/confirm-dialog';
import { SectionCard } from '@/components/dashboard/section-card';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { StatusBadge } from '@/components/status-badge';
import { toast } from '@/components/toast';
import { formatDateTime } from '@/lib/format';
import { PORTAL_QUERY_KEY, portalDevicesQueryOptions, revokeDevice, type TTrustedDevice } from '@/lib/portal-api';

/**
 * Trusted devices (IV-9) with revoke. Revoking the current device sends the
 * investor back through `/verify-device` on the next navigation.
 */
export function TrustedDevicesCard() {
	const { t, i18n } = useTranslation(['investor', 'common']);
	const confirm = useConfirm();
	const router = useRouter();
	const queryClient = useQueryClient();
	const devices = useQuery(portalDevicesQueryOptions);

	const revoke = useMutation({
		mutationFn: (device: TTrustedDevice) => revokeDevice(device.id),
		onSuccess: async (_result, device) => {
			toast.success(t('devices.revoked'));
			if (device.current) {
				queryClient.removeQueries({ queryKey: PORTAL_QUERY_KEY });
				await router.invalidate();
				return;
			}
			await queryClient.invalidateQueries({ queryKey: portalDevicesQueryOptions.queryKey });
		},
		onError: (error) => toast.error(error instanceof Error ? error.message : t('common:error.failed')),
	});

	async function askRevoke(device: TTrustedDevice) {
		const ok = await confirm({
			title: t('devices.revokeConfirmTitle'),
			description: t('devices.revokeConfirmDescription'),
			confirmLabel: t('devices.revoke'),
			destructive: true,
		});
		if (ok) revoke.mutate(device);
	}

	return (
		<SectionCard title={t('devices.title')} description={t('devices.description')}>
			{devices.isPending ? (
				<SectionSkeleton />
			) : devices.isError ? (
				<ErrorState error={devices.error} size='sm' />
			) : devices.data.length === 0 ? (
				<EmptyState size='sm' icon={MonitorSmartphone} title={t('devices.empty')} />
			) : (
				<ul className='flex flex-col divide-y'>
					{devices.data.map((device) => (
						<li key={device.id} className='flex flex-wrap items-center justify-between gap-3 py-3'>
							<div className='min-w-0'>
								<p className='flex flex-wrap items-center gap-2 font-medium'>
									{device.label ?? t('devices.unnamed')}
									{device.current ? <StatusBadge tone='info'>{t('devices.current')}</StatusBadge> : null}
								</p>
								<p className='text-xs text-muted-foreground'>
									{t('devices.verifiedAt', { date: formatDateTime(device.verifiedAt, i18n.language) })}
									{device.lastUsedAt
										? ` · ${t('devices.lastUsedAt', { date: formatDateTime(device.lastUsedAt, i18n.language) })}`
										: ''}
								</p>
								<p className='text-xs text-muted-foreground'>
									{t('devices.expiresAt', { date: formatDateTime(device.expiresAt, i18n.language) })}
								</p>
							</div>
							<Button variant='outline' size='sm' disabled={revoke.isPending} onClick={() => void askRevoke(device)}>
								{t('devices.revoke')}
							</Button>
						</li>
					))}
				</ul>
			)}
		</SectionCard>
	);
}
