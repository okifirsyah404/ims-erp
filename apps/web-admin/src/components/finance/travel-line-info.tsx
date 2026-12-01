import { useTranslation } from 'react-i18next';
import { AlertTriangle, ExternalLink } from 'lucide-react';

import { Alert, AlertTitle } from '@ims-erp/ui/components/alert';
import { Badge } from '@ims-erp/ui/components/badge';
import type { TTravelLineFields } from '@/lib/finance-api';
import { formatAmount } from '@/lib/format';
import { countOverLimit } from './travel-over-limit';

/**
 * Travel detail of one claim or settlement line from the employee portal
 * (M09-19, BP-4/BP-6): category, transport kind or nights, the over-limit
 * warning with the limit that applied and the employee's reason, and the
 * receipt link. Renders nothing for a plain ERP line without a receipt.
 */
export function TravelLineInfo({ item }: { item: TTravelLineFields }) {
	const { t } = useTranslation(['finance', 'projects', 'common']);
	if (!item.travelCategory && !item.receiptUrl) return null;
	return (
		<div className='flex flex-col gap-1 text-xs'>
			{item.travelCategory ? (
				<div className='flex flex-wrap items-center gap-1'>
					<Badge variant='outline'>{t(`finance:travelCategory.${item.travelCategory}`)}</Badge>
					{item.transportKind ? (
						<span className='text-muted-foreground'>{t(`projects:transportKind.${item.transportKind}`)}</span>
					) : null}
					{item.nights ? <span className='text-muted-foreground'>{t('finance:travel.nights', { nights: item.nights })}</span> : null}
					{item.isOverLimit ? (
						<Badge variant='destructive' title={t('finance:travel.overLimitHint')}>
							{t('finance:travel.overLimit')}
						</Badge>
					) : null}
				</div>
			) : null}
			{item.isOverLimit && item.limitAmount != null ? (
				<span className='text-muted-foreground'>{t('finance:travel.limit', { amount: formatAmount(item.limitAmount) })}</span>
			) : null}
			{item.isOverLimit && item.overLimitReason ? (
				<span className='whitespace-pre-wrap'>{t('finance:travel.reason', { reason: item.overLimitReason })}</span>
			) : null}
			{item.receiptUrl ? (
				<a
					href={item.receiptUrl}
					target='_blank'
					rel='noopener noreferrer'
					className='inline-flex w-fit items-center gap-1 text-primary hover:underline'
				>
					<ExternalLink className='size-3' />
					{t('finance:travel.receipt')}
				</a>
			) : null}
		</div>
	);
}

/** Banner above the lines when any of them is over the travel cost limit. */
export function OverLimitBanner({ items }: { items: TTravelLineFields[] }) {
	const { t } = useTranslation(['finance']);
	const lines = countOverLimit(items);
	if (lines === 0) return null;
	return (
		<Alert variant='destructive'>
			<AlertTriangle />
			<AlertTitle>{t('finance:travel.overLimitBanner', { lines })}</AlertTitle>
		</Alert>
	);
}
