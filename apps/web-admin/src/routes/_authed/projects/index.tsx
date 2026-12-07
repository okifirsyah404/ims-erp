import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useDeferredValue, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@ims-erp/ui/components/input-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { FolderKanban, Search } from 'lucide-react';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { formatBusinessDate } from '@/lib/format';
import {
	PROJECT_KINDS,
	PROJECT_STATUS_VARIANT,
	PROJECT_STATUSES,
	projectsQueryOptions,
	type TProject,
	type TProjectKind,
	type TProjectStatus,
} from '@/lib/project-api';
import { useListState } from '@/lib/list-state-store';
import { ProjectKindBadge } from '@/components/projects/project-kind';
import { PROJECT_KIND_LABEL } from '@/components/projects/project-kind-meta';
import { ServerSortHeader, type TServerSort } from '@/components/data-table/server-sort-header';

const PAGE_SIZE = 20;

/** Server-side sort keys the project list whitelists (BE-1). */
type TProjectSort = 'code' | 'status' | 'title' | 'targetStartDate' | 'targetEndDate' | 'stage' | 'createdAt';

/**
 * `/projects` — projects visible to the caller (M07, ADR-0011 step 6a).
 * There is no create button: every project comes from its sales order (BE-3-6, WA-10-3).
 */
export const Route = createFileRoute('/_authed/projects/')({
	component: ProjectListPage,
});

function ProjectListPage() {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const list = useListState('projects', { limit: PAGE_SIZE });
	const status = (list.filters.status as TProjectStatus | undefined) ?? '';
	const kind = (list.filters.kind as TProjectKind | undefined) ?? '';
	const deferredSearch = useDeferredValue(list.search.trim());
	const onSort = (next: TServerSort<TProjectSort>) => list.setSort(next.key, next.order);
	const sortHeader = (title: string, key: TProjectSort) => () => (
		<ServerSortHeader
			title={title}
			sortKey={key}
			sort={{ key: list.sort as TProjectSort, order: list.order }}
			onSortChange={onSort}
		/>
	);
	const { data, isPending, isError, error } = useQuery(
		projectsQueryOptions({
			page: list.page,
			limit: list.limit,
			search: deferredSearch || undefined,
			status: status || undefined,
			kind: kind || undefined,
			sort: list.sort as TProjectSort,
			order: list.order,
		}),
	);

	const columns = useMemo<ColumnDef<DataTableFeatures, TProject, CellData>[]>(
		() => [
			{
				id: 'code',
				header: sortHeader(t('projects:field.code'), 'code'),
				cell: ({ row }) => (
					<Link
						to='/projects/$projectId'
						params={{ projectId: row.original.id }}
						className='font-medium hover:underline'
					>
						{row.original.code}
					</Link>
				),
			},
			{
				id: 'title',
				header: sortHeader(t('projects:field.title'), 'title'),
				cell: ({ row }) => (
					<>
						<div>{row.original.title}</div>
						<div className='text-xs text-muted-foreground'>{row.original.customerName}</div>
					</>
				),
			},
			{
				id: 'kind',
				header: t('projects:field.kind'),
				cell: ({ row }) => <ProjectKindBadge kind={row.original.kind} />,
			},
			{
				id: 'pic',
				header: t('projects:field.pic'),
				cell: ({ row }) => row.original.pic?.name ?? <span className='text-muted-foreground'>{t('projects:detail.picNotSet')}</span>,
			},
			{
				id: 'stage',
				header: sortHeader(t('projects:field.stage'), 'stage'),
				cell: ({ row }) => t(`projects:stage.${row.original.stage}`),
			},
			{
				id: 'targetEnd',
				header: sortHeader(t('projects:field.targetEnd'), 'targetEndDate'),
				meta: { cellClassName: 'text-muted-foreground' },
				cell: ({ row }) =>
					row.original.targetEndDate
						? formatBusinessDate(row.original.targetEndDate, i18n.language)
						: '—',
			},
			{
				id: 'status',
				header: t('projects:field.status'),
				cell: ({ row }) => (
					<Badge variant={PROJECT_STATUS_VARIANT[row.original.status]}>
						{t(`projects:status.${row.original.status}`)}
					</Badge>
				),
			},
		],
		[t, i18n.language, list.sort, list.order],
	);

	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('projects:list.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('projects:list.description')}</p>
				</div>
			</div>
			<div className='flex flex-wrap gap-2'>
				<Select
					value={status || 'all'}
					onValueChange={(value: string | null) => {
						list.setFilters({
							...list.filters,
							status: value === null || value === 'all' ? undefined : (value as TProjectStatus),
						});
					}}
				>
					<SelectTrigger aria-label={t('projects:field.status')}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='all'>{t('projects:list.allStatuses')}</SelectItem>
						{PROJECT_STATUSES.map((value) => (
							<SelectItem key={value} value={value}>
								{t(`projects:status.${value}`)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Select
					value={kind || 'all'}
					onValueChange={(value: string | null) => {
						list.setFilters({
							...list.filters,
							kind: value === null || value === 'all' ? undefined : (value as TProjectKind),
						});
					}}
				>
					<SelectTrigger aria-label={t('projects:field.kind')}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='all'>{t('projects:list.allKinds')}</SelectItem>
						{PROJECT_KINDS.map((value) => (
							<SelectItem key={value} value={value}>
								{t(PROJECT_KIND_LABEL[value])}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<InputGroup className='max-w-sm'>
					<InputGroupAddon align='inline-start'>
						<Search aria-hidden='true' />
					</InputGroupAddon>
					<InputGroupInput
						type='search'
						aria-label={t('projects:list.search')}
						placeholder={t('projects:list.search')}
						value={list.search}
						onChange={(event) => list.setSearch(event.target.value)}
					/>
				</InputGroup>
			</div>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && data.data.length === 0 ? (
					<EmptyState icon={FolderKanban} title={t('projects:list.empty')} description={t('projects:list.emptyHint')} />
				) : (
					<>
						<DataTable columns={columns} data={data?.data ?? []} getRowId={(row) => row.id} loading={isPending} />
						{data && data.meta.totalPages > 1 && (
							<PaginationControls meta={data.meta} onPageChange={list.setPage} />
						)}
					</>
				)}
			</DataTableCard>
		</div>
	);
}
