import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { DataTableCard } from '@/components/data-table/data-table-card';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SiteVisitList } from '@/components/hr/site-visit-list';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { todayBusinessDate } from '@/lib/format';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { siteVisitProjectsQueryOptions, siteVisitsQueryOptions } from '@/lib/project-api';
import { ProjectFilterCombobox } from '@/components/hr/project-filter-combobox';
import { usePermission } from '@/lib/use-permission';

const ALL = 'all';

const DAY_MS = 86_400_000;
/** Monday of the week holding a business date (Monday first). */
export function mondayOf(date: string): string {
	const day = new Date(`${date}T00:00:00Z`);
	return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}

/**
 * `/hr/site-visits` — every check-in at a project site (PK-9, KL 6.4, KF-E1),
 * office and field staff alike, for the owner and HR (`attendance:read`,
 * Dafrin 2026-12-01). Opens on this week (Monday to today, U-19); the range,
 * person, project and radius status narrow it. Each row shows the distance against the radius, the selfie and the
 * point on Google Maps.
 */
export const Route = createFileRoute('/_authed/hr/site-visits/')({
	component: SiteVisitsPage,
});

function SiteVisitsPage() {
	const { t } = useTranslation(['hr', 'common']);
	const canRead = usePermission('attendance.read');
	const today = todayBusinessDate();
	const [from, setFrom] = useState(() => mondayOf(today));
	const [status, setStatus] = useState<'verified' | 'out_of_range' | typeof ALL>(ALL);
	const [to, setTo] = useState(today);
	const [projectId, setProjectId] = useState('');
	const [employeeId, setEmployeeId] = useState('');
	const [page, setPage] = useState(1);
	const valid = from !== '' && to !== '' && from <= to;

	const visits = useQuery({
		...siteVisitsQueryOptions({
			page,
			limit: 50,
			from,
			to,
			projectId: projectId || undefined,
			employeeId: employeeId || undefined,
			status: status === ALL ? undefined : status,
		}),
		enabled: canRead && valid,
	});
	const projects = useQuery({ ...siteVisitProjectsQueryOptions(), enabled: canRead });

	if (!canRead) {
		return <div className='text-muted-foreground text-sm'>{t('hr:siteVisits.noPermission')}</div>;
	}

	const rows = visits.data?.data ?? [];

	return (
		<div className='flex flex-col gap-6'>
			<div>
				<h1 className='font-semibold text-2xl tracking-tight'>{t('hr:siteVisits.title')}</h1>
				<p className='text-muted-foreground text-sm'>{t('hr:siteVisits.description')}</p>
			</div>
			<div className='flex flex-wrap items-end gap-3'>
				<DatePicker
					className='w-44'
					aria-label={t('hr:siteVisits.from')}
					value={from}
					onChange={(value) => {
						setFrom(value);
						setPage(1);
					}}
				/>
				<DatePicker
					className='w-44'
					aria-label={t('hr:siteVisits.to')}
					min={from}
					value={to}
					onChange={(value) => {
						setTo(value);
						setPage(1);
					}}
				/>
				{/* U-19: options from the visits themselves (attendance:read), searchable. */}
				<ProjectFilterCombobox
					className='w-64'
					projects={projects.data ?? []}
					value={projectId}
					allLabel={t('hr:siteVisits.allProjects')}
					onChange={(value) => {
						setProjectId(value);
						setPage(1);
					}}
				/>
				<Select
					value={status}
					onValueChange={(value) => {
						setStatus((value ?? ALL) as typeof status);
						setPage(1);
					}}
				>
					<SelectTrigger className='w-44' aria-label={t('hr:siteVisits.statusFilter')}>
						<SelectValue>{(value: string) => (value === ALL ? t('hr:siteVisits.allStatuses') : t(`hr:siteVisits.status.${value as 'verified'}`))}</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={ALL}>{t('hr:siteVisits.allStatuses')}</SelectItem>
						<SelectItem value='verified'>{t('hr:siteVisits.status.verified')}</SelectItem>
						<SelectItem value='out_of_range'>{t('hr:siteVisits.status.out_of_range')}</SelectItem>
					</SelectContent>
				</Select>
				{/* U-18: searchable picker instead of a dropdown capped at 100 employees. */}
				<EmployeeCombobox
					className='w-64'
					value={employeeId}
					allowAll={t('hr:siteVisits.allEmployees')}
					onChange={(value) => {
						setEmployeeId(value);
						setPage(1);
					}}
				/>
			</div>
			<DataTableCard>
				{!valid ? (
					<EmptyState title={t('hr:siteVisits.badRange')} size='sm' />
				) : visits.isError ? (
					<ErrorState error={visits.error} />
				) : (
					<SiteVisitList visits={rows} loading={visits.isPending} />
				)}
				{visits.data && visits.data.meta.totalPages > 1 ? (
					<PaginationControls meta={visits.data.meta} onPageChange={setPage} />
				) : null}
			</DataTableCard>
		</div>
	);
}
