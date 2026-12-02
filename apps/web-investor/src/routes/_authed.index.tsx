import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { FileDown, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Button } from '@ims-erp/ui/components/button';
import { NativeSelect, NativeSelectOption } from '@ims-erp/ui/components/native-select';
import { DashboardCharts } from '@/components/dashboard/dashboard-charts';
import { LoansSection } from '@/components/dashboard/loans-section';
import { ProfitSharingSection } from '@/components/dashboard/profit-sharing-section';
import { ProjectsSection } from '@/components/dashboard/projects-section';
import { SectionCard } from '@/components/dashboard/section-card';
import { SummaryCards } from '@/components/dashboard/summary-cards';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FundTable } from '@/components/fund-table';
import { PageSkeleton } from '@/components/page-skeleton';
import { ReportCard } from '@/components/report-card';
import { toast } from '@/components/toast';
import { dashboardYears } from '@/lib/dashboard';
import { downloadFile } from '@/lib/download';
import { currentBusinessYear } from '@/lib/format';
import { portalDashboardQueryOptions, portalExportPath } from '@/lib/portal-api';

const searchSchema = z.object({
	year: z.coerce.number().int().min(2000).max(2999).optional().catch(undefined),
});

/**
 * Dasbor (decision 3a): one full page per year - cards, charts, profit
 * sharing with the calculation, loans, funded projects, published reports and
 * the deposit/withdrawal history, plus the yearly PDF/Excel export.
 */
export const Route = createFileRoute('/_authed/')({
	validateSearch: searchSchema,
	component: DashboardPage,
});

function DashboardPage() {
	const { t } = useTranslation('investor');
	const { investor } = Route.useRouteContext();
	const search = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	const thisYear = currentBusinessYear();
	const year = search.year ?? thisYear;
	const dashboard = useQuery(portalDashboardQueryOptions(year));
	const [exporting, setExporting] = useState<'pdf' | 'xlsx' | null>(null);

	async function exportFile(format: 'pdf' | 'xlsx') {
		setExporting(format);
		try {
			await downloadFile(portalExportPath(format, year), `${investor.code}-${year}.${format}`);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		} finally {
			setExporting(null);
		}
	}

	const years = dashboardYears(dashboard.data?.yearly.map((row) => row.year) ?? [], thisYear);

	return (
		<div className='flex flex-col gap-4 md:gap-6'>
			<div className='flex flex-wrap items-end justify-between gap-3'>
				<div>
					<h2 className='text-2xl font-semibold tracking-tight'>{t('dashboard.greeting', { name: investor.name })}</h2>
					<p className='text-sm text-muted-foreground'>{t('dashboard.subtitle', { year })}</p>
				</div>
				<div className='flex flex-wrap items-center gap-2'>
					<label className='flex items-center gap-2 text-sm'>
						<span className='text-muted-foreground'>{t('dashboard.year')}</span>
						<NativeSelect
							value={String(year)}
							onChange={(event) => void navigate({ search: { year: Number(event.target.value) } })}
						>
							{years.map((option) => (
								<NativeSelectOption key={option} value={option}>
									{option}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</label>
					<Button variant='outline' disabled={exporting !== null} onClick={() => void exportFile('pdf')}>
						<FileDown />
						{exporting === 'pdf' ? t('dashboard.exporting') : t('dashboard.exportPdf')}
					</Button>
					<Button variant='outline' disabled={exporting !== null} onClick={() => void exportFile('xlsx')}>
						<FileSpreadsheet />
						{exporting === 'xlsx' ? t('dashboard.exporting') : t('dashboard.exportExcel')}
					</Button>
				</div>
			</div>

			{dashboard.isPending ? (
				<PageSkeleton cards={3} />
			) : dashboard.isError ? (
				<ErrorState error={dashboard.error} bordered />
			) : (
				<>
					<SummaryCards cards={dashboard.data.cards} year={year} />
					<DashboardCharts dashboard={dashboard.data} />
					<ProfitSharingSection entries={dashboard.data.profitSharing} />
					<div className='grid gap-4 xl:grid-cols-2'>
						<LoansSection loans={dashboard.data.loans} />
						<ProjectsSection projects={dashboard.data.projects} />
					</div>
					<SectionCard title={t('reports.title')} description={t('reports.description')}>
						{dashboard.data.reports.length === 0 ? (
							<EmptyState size='sm' title={t('reports.emptyYear', { year })} />
						) : (
							<div className='grid gap-3 md:grid-cols-2'>
								{dashboard.data.reports.map((report) => (
									<ReportCard key={report.id} report={report} />
								))}
							</div>
						)}
					</SectionCard>
					<SectionCard title={t('history.title')} description={t('history.description')}>
						{dashboard.data.history.length === 0 ? (
							<EmptyState size='sm' title={t('history.empty')} />
						) : (
							<FundTable funds={dashboard.data.history} />
						)}
					</SectionCard>
				</>
			)}
		</div>
	);
}
