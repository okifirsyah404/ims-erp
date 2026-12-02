import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@ims-erp/ui/components/collapsible';
import { EmptyState } from '@/components/empty-state';
import { StatusBadge } from '@/components/status-badge';
import { payoutStatusTone } from '@/lib/status-tone';
import { formatAmount, formatBps, formatBusinessDate } from '@/lib/format';
import { profitSharingBase } from '@/lib/dashboard';
import type { TProfitSharingEntry } from '@/lib/portal-api';
import { AmountRow, SectionCard } from './section-card';

function PeriodBreakdown({ entry }: { entry: TProfitSharingEntry }) {
	const { t, i18n } = useTranslation(['investor', 'common']);
	const b = entry.breakdown;
	const line = entry.line;
	const negative = (minor: number) => (minor > 0 ? `− ${formatAmount(minor)}` : formatAmount(0));

	return (
		<dl className='grid gap-0 rounded-md border bg-muted/30 px-3 py-2'>
			<AmountRow label={t('step.profitAfterTax')} value={formatAmount(b.profitAfterTax)} />
			{/* Q29: already inside the profit after tax — information, not a subtraction step. */}
			<AmountRow label={t('step.projectFundShare')} value={formatAmount(b.projectFundShare)} muted />
			<AmountRow label={t('step.lossCarriedIn')} value={negative(b.lossCarriedIn)} />
			<AmountRow emphasis label={t('step.base')} value={formatAmount(profitSharingBase(entry))} />
			{b.lossCarriedOut > 0 ? (
				<AmountRow label={t('step.lossCarriedOut')} value={formatAmount(b.lossCarriedOut)} muted />
			) : null}
			<AmountRow
				label={t('step.reserve', { percent: formatBps(b.reserveBps, i18n.language) })}
				value={negative(b.reserveAmount)}
			/>
			<AmountRow emphasis label={t('step.distributable')} value={formatAmount(b.distributableAmount)} />
			<AmountRow
				label={t('step.investorPool', { percent: formatBps(b.investorShareBps, i18n.language) })}
				value={formatAmount(b.investorPoolAmount)}
			/>
			<AmountRow label={t('step.totalAverageCapital')} value={formatAmount(b.totalAverageCapital)} muted />
			{line ? (
				<>
					<AmountRow label={t('step.yourAverageCapital')} value={formatAmount(line.averageCapital)} />
					<AmountRow emphasis label={t('step.yourShare')} value={formatAmount(line.shareAmount)} />
					<AmountRow label={t('step.deferredIn')} value={formatAmount(line.deferredIn)} />
					<AmountRow label={t('step.cashBalance')} value={formatAmount(b.cashBalance)} muted />
					<AmountRow label={t('step.minCash')} value={formatAmount(b.minCashBalance)} muted />
					<AmountRow label={t('step.cashCap')} value={formatAmount(b.cashCapAmount)} muted />
					<AmountRow label={t('step.deferredOut')} value={negative(line.deferredOut)} />
					<AmountRow emphasis label={t('step.payable')} value={formatAmount(line.payableAmount)} />
					<AmountRow
						label={t('step.paymentStatus')}
						value={
							<span className='inline-flex flex-wrap items-center justify-end gap-2'>
								<StatusBadge tone={payoutStatusTone(line.status)}>{t(`investor:lineStatus.${line.status}`)}</StatusBadge>
								{line.paidOn ? (
									<span className='text-xs text-muted-foreground'>
										{t('step.paidOn', { date: formatBusinessDate(line.paidOn, i18n.language) })}
									</span>
								) : null}
							</span>
						}
					/>
				</>
			) : (
				<p className='py-2 text-sm text-muted-foreground'>{t('step.noLine')}</p>
			)}
		</dl>
	);
}

function PeriodItem({ entry }: { entry: TProfitSharingEntry }) {
	const { t, i18n } = useTranslation(['investor', 'common']);
	const [open, setOpen] = useState(false);

	return (
		<Collapsible open={open} onOpenChange={setOpen} className='rounded-lg border'>
			<CollapsibleTrigger className='flex w-full flex-wrap items-center gap-x-4 gap-y-1 p-3 text-left hover:bg-muted/40'>
				<div className='min-w-0 flex-1'>
					<p className='font-medium'>{entry.code}</p>
					<p className='text-xs text-muted-foreground'>
						{formatBusinessDate(entry.periodStart, i18n.language)} – {formatBusinessDate(entry.periodEnd, i18n.language)}
					</p>
				</div>
				<div className='text-right'>
					<p className='text-xs text-muted-foreground'>{t('profitSharing.yourPayable')}</p>
					<p className='font-semibold tabular-nums'>{formatAmount(entry.line?.payableAmount ?? 0)}</p>
				</div>
				<StatusBadge tone={payoutStatusTone(entry.status)}>{t(`investor:periodStatus.${entry.status}`)}</StatusBadge>
				<span className='flex items-center gap-1 text-xs text-muted-foreground'>
					{open ? t('profitSharing.hideDetail') : t('profitSharing.showDetail')}
					<ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />
				</span>
			</CollapsibleTrigger>
			<CollapsibleContent className='px-3 pb-3'>
				<PeriodBreakdown entry={entry} />
			</CollapsibleContent>
		</Collapsible>
	);
}

/** Published profit-sharing periods of the year, each expandable to the full calculation. */
export function ProfitSharingSection({ entries }: { entries: TProfitSharingEntry[] }) {
	const { t } = useTranslation(['investor', 'common']);
	return (
		<SectionCard title={t('profitSharing.title')} description={t('profitSharing.description')}>
			{entries.length === 0 ? (
				<EmptyState size='sm' title={t('profitSharing.empty')} />
			) : (
				<div className='flex flex-col gap-2'>
					{entries.map((entry) => (
						<PeriodItem key={entry.periodId} entry={entry} />
					))}
				</div>
			)}
		</SectionCard>
	);
}
