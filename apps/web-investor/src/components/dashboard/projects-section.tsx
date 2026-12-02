import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/empty-state';
import { StatusBadge } from '@/components/status-badge';
import { payoutStatusTone } from '@/lib/status-tone';
import { formatAmount, formatBps, formatBusinessDate } from '@/lib/format';
import type { TProjectEntry } from '@/lib/portal-api';
import { AmountRow, SectionCard } from './section-card';

function ProjectCard({ entry }: { entry: TProjectEntry }) {
	const { t, i18n } = useTranslation(['investor', 'common']);
	const settlement = entry.settlement;
	const closed = entry.projectStatus === 'closed';

	return (
		<div className='flex flex-col gap-3 rounded-lg border p-3'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div className='min-w-0'>
					<p className='font-medium'>{entry.projectTitle ?? entry.agreementCode}</p>
					<p className='text-xs text-muted-foreground'>
						{[entry.projectCode, entry.agreementCode].filter(Boolean).join(' · ')}
					</p>
				</div>
				<div className='flex flex-wrap gap-1'>
					<StatusBadge tone={closed ? 'success' : 'info'}>
						{closed ? t('projects.closed') : t('projects.running')}
					</StatusBadge>
					<StatusBadge tone={entry.agreementStatus === 'active' ? 'info' : 'muted'}>
						{t(`investor:agreementStatus.${entry.agreementStatus}`)}
					</StatusBadge>
				</div>
			</div>
			<dl className='grid gap-0'>
				<AmountRow label={t('projects.committed')} value={formatAmount(entry.committedAmount)} />
			</dl>
			<p className='text-xs text-muted-foreground'>
				{t('projects.marginShare', { percent: formatBps(entry.marginShareBps, i18n.language) })}
			</p>
			{settlement ? (
				<dl className='grid gap-0 rounded-md border bg-muted/30 px-3 py-2'>
					<div className='flex items-center justify-between gap-2 pb-1'>
						<span className='text-sm font-medium'>{settlement.code}</span>
						<StatusBadge tone={payoutStatusTone(settlement.status)}>
							{t(`investor:settlementStatus.${settlement.status}`)}
						</StatusBadge>
					</div>
					<AmountRow label={t('projects.contractValue')} value={formatAmount(settlement.contractValue)} />
					<AmountRow label={t('projects.projectCost')} value={formatAmount(settlement.projectCost)} />
					<AmountRow emphasis label={t('projects.margin')} value={formatAmount(settlement.margin)} />
					<AmountRow
						label={`${t('projects.share')} (${formatBps(settlement.marginShareBps, i18n.language)})`}
						value={formatAmount(settlement.shareAmount)}
					/>
					<AmountRow label={t('projects.principal')} value={formatAmount(settlement.principalAmount)} />
					<AmountRow emphasis label={t('projects.totalSettlement')} value={formatAmount(settlement.totalAmount)} />
					{settlement.paidOn ? (
						<p className='pt-1 text-xs text-muted-foreground'>
							{t('step.paidOn', { date: formatBusinessDate(settlement.paidOn, i18n.language) })}
						</p>
					) : null}
				</dl>
			) : (
				<p className='text-sm text-muted-foreground'>{t('projects.noSettlement')}</p>
			)}
		</div>
	);
}

/** Funded projects with their settlement once the project closed (decision 9). */
export function ProjectsSection({ projects }: { projects: TProjectEntry[] }) {
	const { t } = useTranslation(['investor', 'common']);
	return (
		<SectionCard title={t('projects.title')} description={t('projects.description')}>
			{projects.length === 0 ? (
				<EmptyState size='sm' title={t('projects.empty')} />
			) : (
				<div className='grid gap-3 md:grid-cols-2'>
					{projects.map((entry) => (
						<ProjectCard key={entry.agreementId} entry={entry} />
					))}
				</div>
			)}
		</SectionCard>
	);
}
