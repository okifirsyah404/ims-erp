import { useTranslation } from 'react-i18next';
import { Badge } from '@ims-erp/ui/components/badge';
import { FileText } from 'lucide-react';
import type { TTravelItem } from '@/lib/finance-portal-api';
import { formatBusinessDate, formatIdr } from '@/lib/format';

/**
 * The stored lines of a settlement or a claim (M09-19): date, category,
 * amount, the over-limit mark with its reason, and a link to the receipt.
 */
export function TravelItemsList({ items }: { items: TTravelItem[] }) {
	const { t, i18n } = useTranslation('employee');
	return (
		<ul className='divide-y rounded-md border bg-muted/30'>
			{items.map((item) => (
				<li key={item.id} className='space-y-1 p-3 text-sm'>
					<div className='flex flex-wrap items-start justify-between gap-2'>
						<div className='min-w-0 space-y-0.5'>
							<p className='font-medium break-words'>{item.description ?? '—'}</p>
							<p className='text-xs text-muted-foreground'>
								{formatBusinessDate(item.expenseDate, i18n.language)}
								{item.travelCategory ? ` · ${t(`travelCategory.${item.travelCategory}`)}` : ''}
								{item.transportKind ? ` · ${t(`transportKind.${item.transportKind}`)}` : ''}
								{item.nights ? ` · ${t('travel.nightsValue', { nights: item.nights })}` : ''}
							</p>
						</div>
						<p className='font-medium whitespace-nowrap'>{formatIdr(item.amount + item.taxAmount)}</p>
					</div>
					<div className='flex flex-wrap items-center gap-2'>
						{item.isOverLimit ? (
							<Badge
								variant='destructive'
								title={t('travel.overLimitTitle', {
									limit: item.limitAmount == null ? '—' : formatIdr(item.limitAmount),
									reason: item.overLimitReason ?? '—',
								})}
							>
								{t('travel.overLimitMark')}
							</Badge>
						) : null}
						{item.receiptUrl ? (
							<a
								href={item.receiptUrl}
								target='_blank'
								rel='noreferrer'
								className='inline-flex items-center gap-1 text-xs text-primary underline-offset-4 hover:underline'
							>
								<FileText className='size-3.5' />
								{t('travel.viewReceipt')}
							</a>
						) : (
							<span className='text-xs text-muted-foreground'>{t('travel.noReceipt')}</span>
						)}
					</div>
					{item.isOverLimit && item.overLimitReason ? (
						<p className='text-xs text-muted-foreground'>{t('travel.reasonValue', { reason: item.overLimitReason })}</p>
					) : null}
				</li>
			))}
		</ul>
	);
}
