import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { ReportCard } from '@/components/report-card';
import { portalReportsQueryOptions } from '@/lib/portal-api';

/** Laporan (`/reports`): every yearly report the owner has published, newest first. */
export const Route = createFileRoute('/_authed/reports')({
	component: ReportsPage,
});

function ReportsPage() {
	const { t } = useTranslation('investor');
	const reports = useQuery(portalReportsQueryOptions);
	const sorted = [...(reports.data ?? [])].sort((a, b) => b.periodYear - a.periodYear);

	return (
		<div className='flex flex-col gap-4 md:gap-6'>
			<div>
				<h2 className='text-2xl font-semibold tracking-tight'>{t('reports.title')}</h2>
				<p className='text-sm text-muted-foreground'>{t('reports.description')}</p>
			</div>
			{reports.isPending ? (
				<PageSkeleton cards={2} />
			) : reports.isError ? (
				<ErrorState error={reports.error} bordered />
			) : sorted.length === 0 ? (
				<EmptyState bordered title={t('reports.empty')} />
			) : (
				<div className='grid gap-4 md:grid-cols-2'>
					{sorted.map((report) => (
						<ReportCard key={report.id} report={report} />
					))}
				</div>
			)}
		</div>
	);
}
