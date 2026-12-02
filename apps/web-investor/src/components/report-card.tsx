import { useTranslation } from 'react-i18next';
import { AmountRow } from '@/components/dashboard/section-card';
import { formatAmount, formatDateTime } from '@/lib/format';
import type { TPortalReport } from '@/lib/portal-api';

/** One published yearly report (decision 11): revenue, profit after tax, profit shared, summary. */
export function ReportCard({ report }: { report: TPortalReport }) {
	const { t, i18n } = useTranslation('investor');
	return (
		<article className='flex flex-col gap-2 rounded-lg border p-4'>
			<header className='flex flex-wrap items-baseline justify-between gap-2'>
				<div>
					<p className='text-xs text-muted-foreground'>{t('reports.yearLabel', { year: report.periodYear })}</p>
					<h3 className='font-semibold'>{report.title}</h3>
				</div>
				<span className='text-xs text-muted-foreground'>
					{t('reports.publishedAt', { date: formatDateTime(report.publishedAt, i18n.language) })}
				</span>
			</header>
			<dl className='grid gap-0'>
				<AmountRow label={t('reports.revenue')} value={formatAmount(report.revenue)} />
				<AmountRow label={t('reports.profitAfterTax')} value={formatAmount(report.profitAfterTax)} />
				<AmountRow emphasis label={t('reports.profitShared')} value={formatAmount(report.profitShared)} />
			</dl>
			{report.summary ? <p className='text-sm whitespace-pre-line text-muted-foreground'>{report.summary}</p> : null}
		</article>
	);
}
