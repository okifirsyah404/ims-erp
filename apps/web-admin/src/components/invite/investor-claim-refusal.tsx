import { useTranslation } from 'react-i18next';

import type { TClaimTarget } from '@/lib/claim-api';

/**
 * Whether web-admin may claim this invitation (G19): an investor invitation
 * is claimed in the investor portal, never here.
 */
export function claimableInWebAdmin(target: Pick<TClaimTarget, 'type'>): boolean {
	return target.type !== 'investor';
}

/**
 * Shown instead of the claim form for an investor invitation (G19): the
 * investor opens the link from the email, which points at the investor
 * portal. Nothing is claimed and no account is touched.
 */
export function InvestorClaimRefusal({ email }: { email: string }) {
	const { t } = useTranslation(['claim']);
	return (
		<div className='flex min-h-svh flex-col items-center justify-center gap-4 bg-muted p-6 text-center'>
			<h1 className='text-xl font-semibold'>{t('claim:investorTitle')}</h1>
			<p className='max-w-sm text-sm text-muted-foreground'>{t('claim:investorRefused', { email })}</p>
		</div>
	);
}
