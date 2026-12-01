import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { DataTableCard } from '@/components/data-table/data-table-card';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SiteVisitList } from '@/components/hr/site-visit-list';
import { SectionSkeleton } from '@/components/page-skeleton';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { todayBusinessDate } from '@/lib/format';
import { employeesQueryOptions } from '@/lib/hr-api';
import { projectsQueryOptions, siteVisitsQueryOptions } from '@/lib/project-api';
import { usePermission } from '@/lib/use-permission';

const ALL = 'all';

/**
 * `/hr/site-visits` — every check-in at a project site (PK-9, KL 6.4, KF-E1),
 * office and field staff alike, for the owner and HR (`attendance:read`,
 * Dafrin 2026-12-01). Opens on today; the range, person and project narrow
 * it. Each row shows the distance against the radius, the selfie and the
 * point on Google Maps.
 */
export const Route = createFileRoute('/_authed/hr/site-visits/')({
	component: SiteVisitsPage,
});

function SiteVisitsPage() {
	const { t } = useTranslation(['hr', 'common']);
	const canRead = usePermission('attendance.read');
	const today = todayBusinessDate();
	const [from, setFrom] = useState(today);
	const [to, setTo] = useState(today);
	const [projectId, setProjectId] = useState(ALL);
	const [employeeId, setEmployeeId] = useState(ALL);
	const [page, setPage] = useState(1);
	const valid = from !== '' && to !== '' && from <= to;

	const visits = useQuery({
		...siteVisitsQueryOptions({
			page,
			limit: 50,
			from,
			to,
			projectId: projectId === ALL ? undefined : projectId,
			employeeId: employeeId === ALL ? undefined : employeeId,
		}),
		enabled: canRead && valid,
	});
	const projects = useQuery({ ...projectsQueryOptions({ limit: 100, status: 'active' }), enabled: canRead });
	const employees = useQuery({ ...employeesQueryOptions({ page: 1, limit: 100, status: 'active' }), enabled: canRead });

	if (!canRead) {
		return <div className='text-muted-foreground text-sm'>{t('hr:siteVisits.noPermission')}</div>;
	}

	const projectLabel = (id: string) => {
		const project = (projects.data?.rows ?? []).find((row) => row.id === id);
		return project ? `${project.code} · ${project.title}` : id;
	};
	const employeeLabel = (id: string) => (employees.data?.rows ?? []).find((row) => row.id === id)?.fullName ?? id;
	const rows = visits.data?.rows ?? [];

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
				<Select
					value={projectId}
					onValueChange={(value) => {
						setProjectId(value ?? ALL);
						setPage(1);
					}}
				>
					<SelectTrigger className='w-64' aria-label={t('hr:siteVisits.project')}>
						<SelectValue>{(value: string) => (value === ALL ? t('hr:siteVisits.allProjects') : projectLabel(value))}</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={ALL}>{t('hr:siteVisits.allProjects')}</SelectItem>
						{(projects.data?.rows ?? []).map((project) => (
							<SelectItem key={project.id} value={project.id}>
								{project.code} · {project.title}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Select
					value={employeeId}
					onValueChange={(value) => {
						setEmployeeId(value ?? ALL);
						setPage(1);
					}}
				>
					<SelectTrigger className='w-56' aria-label={t('hr:siteVisits.employee')}>
						<SelectValue>{(value: string) => (value === ALL ? t('hr:siteVisits.allEmployees') : employeeLabel(value))}</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={ALL}>{t('hr:siteVisits.allEmployees')}</SelectItem>
						{(employees.data?.rows ?? []).map((employee) => (
							<SelectItem key={employee.id} value={employee.id}>
								{employee.fullName}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<DataTableCard>
				{!valid ? (
					<EmptyState title={t('hr:siteVisits.badRange')} size='sm' />
				) : visits.isPending ? (
					<SectionSkeleton />
				) : visits.isError ? (
					<ErrorState error={visits.error} />
				) : rows.length === 0 ? (
					<EmptyState title={t('hr:siteVisits.empty')} description={t('hr:siteVisits.emptyHint')} size='sm' />
				) : (
					<SiteVisitList visits={rows} />
				)}
				{visits.data && visits.data.pagination.totalPages > 1 ? (
					<PaginationControls
						page={visits.data.pagination.page}
						totalPages={visits.data.pagination.totalPages}
						onPageChange={setPage}
					/>
				) : null}
			</DataTableCard>
		</div>
	);
}
