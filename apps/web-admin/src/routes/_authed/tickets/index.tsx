import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@ims-erp/ui/components/input-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Plus, Search } from 'lucide-react';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { formatDateTime } from '@/lib/format';
import {
	TICKET_STATUS_VARIANT,
	TICKET_STATUSES,
	ticketsQueryOptions,
	type TServiceTicket,
	type TTicketStatus,
} from '@/lib/service-ticket-api';
import { useListState } from '@/lib/list-state-store';
import { usePermission } from '@/lib/use-permission';
import { TicketCreateDialog } from '@/components/projects/ticket-create-dialog';
import { ServerSortHeader, type TServerSort } from '@/components/data-table/server-sort-header';

/** `/tickets` — service tickets (M07, ADR-0011 step 6c). */
export const Route = createFileRoute('/_authed/tickets/')({
	validateSearch: (search: Record<string, unknown>): { create?: boolean } =>
		search.create === true || search.create === '1' || search.create === 1
			? { create: true }
			: {},
	component: TicketListPage,
});

/** Server-side sort keys the ticket list whitelists (BE-1). */
type TTicketSort = 'code' | 'status' | 'priority' | 'reportedAt' | 'createdAt';

function TicketListPage() {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const canCreate = usePermission('service_ticket.create');
	const { create } = Route.useSearch();
	const [createOpen, setCreateOpen] = useState(Boolean(create));
	const list = useListState('tickets', { limit: 20 });
	const status = (list.filters.status as TTicketStatus | undefined) ?? '';
	const onSort = (next: TServerSort<TTicketSort>) => list.setSort(next.key, next.order);
	const sortHeader = (title: string, key: TTicketSort) => () => (
		<ServerSortHeader
			title={title}
			sortKey={key}
			sort={{ key: list.sort as TTicketSort, order: list.order }}
			onSortChange={onSort}
		/>
	);
	const deferredSearch = useDeferredValue(list.search.trim());
	const { data, isPending, isError, error } = useQuery(
		ticketsQueryOptions({
			page: list.page,
			limit: list.limit,
			search: deferredSearch || undefined,
			status: status || undefined,
			sort: list.sort as TTicketSort,
			order: list.order,
		}),
	);

	const columns = useMemo<ColumnDef<DataTableFeatures, TServiceTicket, CellData>[]>(
		() => [
			{
				id: 'code',
				header: sortHeader(t('projects:field.code'), 'code'),
				cell: ({ row }) => (
					<>
						<Link
							to='/tickets/$ticketId'
							params={{ ticketId: row.original.id }}
							className='font-medium hover:underline'
						>
							{row.original.code}
						</Link>
						<div className='text-xs text-muted-foreground'>
							{formatDateTime(row.original.reportedAt, i18n.language)}
						</div>
					</>
				),
			},
			{ accessorKey: 'customerName', header: t('projects:ticket.customer') },
			{
				accessorKey: 'complaint',
				header: t('projects:ticket.complaint'),
				meta: { cellClassName: 'max-w-72 truncate' },
			},
			{
				id: 'warranty',
				header: t('projects:ticket.warranty'),
				cell: ({ row }) => (
					<Badge variant={row.original.inWarranty ? 'default' : 'outline'}>
						{row.original.inWarranty
							? t('projects:ticket.inWarranty')
							: t('projects:ticket.outOfWarranty')}
					</Badge>
				),
			},
			{
				id: 'assignee',
				header: t('projects:ticket.assignee'),
				cell: ({ row }) => row.original.assignee?.name ?? '—',
			},
			{
				id: 'status',
				header: sortHeader(t('projects:field.status'), 'status'),
				cell: ({ row }) => (
					<Badge variant={TICKET_STATUS_VARIANT[row.original.status]}>
						{t(`projects:ticketStatus.${row.original.status}`)}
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
					<h1 className='text-2xl font-bold'>{t('projects:tickets.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('projects:tickets.description')}</p>
				</div>
				{canCreate && (
					<Button onClick={() => setCreateOpen(true)}>
						<Plus data-icon='inline-start' />
						{t('projects:tickets.new')}
					</Button>
				)}
			</div>
			<div className='flex flex-wrap gap-2'>
				<Select
					value={status || 'all'}
					onValueChange={(value: string | null) => {
						list.setFilters({
							...list.filters,
							status: value === null || value === 'all' ? undefined : (value as TTicketStatus),
						});
					}}
				>
					<SelectTrigger aria-label={t('projects:field.status')}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='all'>{t('projects:list.allStatuses')}</SelectItem>
						{TICKET_STATUSES.map((value) => (
							<SelectItem key={value} value={value}>
								{t(`projects:ticketStatus.${value}`)}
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
						aria-label={t('projects:tickets.search')}
						placeholder={t('projects:tickets.search')}
						value={list.search}
						onChange={(event) => list.setSearch(event.target.value)}
					/>
				</InputGroup>
			</div>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && data.data.length === 0 ? (
					<EmptyState title={t('projects:tickets.empty')} />
				) : (
					<>
						<DataTable columns={columns} data={data?.data ?? []} getRowId={(row) => row.id} loading={isPending} />
						{data && data.meta.totalPages > 1 && (
							<PaginationControls meta={data.meta} onPageChange={list.setPage} />
						)}
					</>
				)}
			</DataTableCard>
			<TicketCreateDialog open={createOpen} onOpenChange={setCreateOpen} />
		</div>
	);
}
