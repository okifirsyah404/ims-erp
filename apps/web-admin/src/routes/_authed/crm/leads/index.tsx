import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from '@ims-erp/ui/components/alert-dialog';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@ims-erp/ui/components/input-group';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Eye, Plus, Search, SearchX, Trash2, Upload } from 'lucide-react';
import { ServerSortHeader, type TServerSort } from '@/components/data-table/server-sort-header';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { LeadFormDialog } from '@/components/crm/lead-form-dialog';
import { LeadImportDialog } from '@/components/crm/lead-import-dialog';
import {
	LeadFiltersPopover,
	countLeadFilters,
	leadFiltersOf,
	type TLeadFilters,
} from '@/components/crm/lead-filters-popover';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { toast } from '@/components/toast';
import { formatDateTime } from '@/lib/format';
import {
	archiveLead,
	createLead,
	LEAD_STATUS_VARIANT,
	leadsQueryOptions,
	type TLead,
	type TLeadInput,
} from '@/lib/lead-api';
import { useListState } from '@/lib/list-state-store';
import { usePermission } from '@/lib/use-permission';

/** Server-side sort keys the lead list whitelists (BE-1). */
type TLeadSort = 'source' | 'estimatedValue' | 'nextFollowUpAt' | 'status' | 'createdAt';

/** `/crm/leads` — the lead pipeline visible to the caller (ADR-0011 step 3b). */
export const Route = createFileRoute('/_authed/crm/leads/')({
	component: LeadListPage,
});

function LeadListPage() {
	const { t, i18n } = useTranslation(['crm', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const canCreate = usePermission('lead.create');
	const canManage = usePermission('lead.assign');
	const canArchive = usePermission('lead.archive');
	const [creating, setCreating] = useState(false);
	const [importing, setImporting] = useState(false);
	const [archiving, setArchiving] = useState<TLead | null>(null);
	const [submitting, setSubmitting] = useState(false);

	const list = useListState('crm.leads', { limit: 20, sort: 'createdAt', order: 'desc' });
	const filters = leadFiltersOf(list.filters);
	const activeFilters = countLeadFilters(filters);
	const deferredSearch = useDeferredValue(list.search.trim());
	const onSort = (next: TServerSort<TLeadSort>) => list.setSort(next.key, next.order);
	const sortHeader = (title: string, key: TLeadSort) => () => (
		<ServerSortHeader
			title={title}
			sortKey={key}
			sort={{ key: list.sort as TLeadSort, order: list.order }}
			onSortChange={onSort}
		/>
	);
	const { data, isPending, isError, error } = useQuery(
		leadsQueryOptions({
			page: list.page,
			limit: list.limit,
			search: deferredSearch || undefined,
			status: filters.status,
			source: filters.source,
			assigned: filters.assigned,
			followUpDue: filters.followUpDue,
			sort: list.sort as TLeadSort,
			order: list.order,
		}),
	);
	const filtered = deferredSearch !== '' || activeFilters > 0;

	const columns = useMemo<ColumnDef<DataTableFeatures, TLead, CellData>[]>(
		() => [
			{
				id: 'customer',
				header: t('crm:lead.customer'),
				cell: ({ row }) => (
					<>
						<Link
							to='/crm/leads/$leadId'
							params={{ leadId: row.original.id }}
							className='font-medium hover:underline'
						>
							{row.original.customer?.name ?? t('crm:leads.notFound')}
						</Link>
						<div className='text-xs text-muted-foreground'>
							{[row.original.customer?.companyName, row.original.customer?.email, row.original.reference]
								.filter(Boolean)
								.join(' · ')}
						</div>
						{row.original.items.length > 0 && (
							<div className='text-xs text-muted-foreground'>
								{row.original.items
									.map((item) => `${item.product?.name ?? item.productId} ×${Number(item.quantity)}`)
									.join(', ')}
							</div>
						)}
					</>
				),
			},
			{
				id: 'source',
				header: sortHeader(t('crm:lead.source'), 'source'),
				cell: ({ row }) => t(`crm:leadSource.${row.original.source}`),
			},
			{
				id: 'status',
				header: sortHeader(t('crm:lead.status'), 'status'),
				cell: ({ row }) => (
					<Badge variant={LEAD_STATUS_VARIANT[row.original.status]}>
						{t(`crm:leadStatus.${row.original.status}`)}
					</Badge>
				),
			},
			{
				id: 'assignee',
				header: t('crm:lead.assignee'),
				meta: { cellClassName: 'text-muted-foreground' },
				cell: ({ row }) => row.original.assignee?.name ?? t('crm:lead.unassigned'),
			},
			{
				id: 'nextFollowUpAt',
				header: sortHeader(t('crm:lead.nextFollowUpAt'), 'nextFollowUpAt'),
				meta: { cellClassName: 'text-muted-foreground' },
				cell: ({ row }) => formatDateTime(row.original.nextFollowUpAt, i18n.language),
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('common:action.actions')}
						actions={[
							{
								key: 'open',
								label: t('crm:leads.open'),
								icon: Eye,
								onSelect: () =>
									void navigate({ to: '/crm/leads/$leadId', params: { leadId: row.original.id } }),
							},
							{
								key: 'archive',
								label: t('crm:leads.archive'),
								icon: Trash2,
								destructive: true,
								hidden: !canArchive,
								onSelect: () => setArchiving(row.original),
							},
						]}
					/>
				),
			},
		],
		[t, i18n.language, list.sort, list.order, canArchive, navigate],
	);

	/** Failures reach the dialog, which shows them per field (P7-6). */
	async function handleCreate(input: TLeadInput) {
		const created = await createLead(input);
		await queryClient.invalidateQueries({ queryKey: ['crm', 'leads'] });
		toast.success(t('crm:leads.saved'));
		void navigate({ to: '/crm/leads/$leadId', params: { leadId: created.id } });
	}

	async function handleArchive(lead: TLead) {
		setSubmitting(true);
		try {
			await archiveLead(lead.id);
			await queryClient.invalidateQueries({ queryKey: ['crm', 'leads'] });
			toast.success(t('crm:leads.archived'));
			setArchiving(null);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setSubmitting(false);
		}
	}

	function applyFilters(next: TLeadFilters) {
		list.setFilters({
			status: next.status,
			source: next.source,
			assigned: next.assigned,
			followUpDue: next.followUpDue,
		});
	}

	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('crm:leads.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('crm:leads.description')}</p>
				</div>
				{canCreate && (
					<div className='flex flex-wrap gap-2'>
						<Button variant='outline' onClick={() => setImporting(true)}>
							<Upload data-icon='inline-start' />
							{t('crm:leads.import')}
						</Button>
						<Button onClick={() => setCreating(true)}>
							<Plus data-icon='inline-start' />
							{t('crm:leads.new')}
						</Button>
					</div>
				)}
			</div>

			<div className='flex flex-wrap items-center gap-2'>
				<InputGroup className='max-w-sm'>
					<InputGroupAddon align='inline-start'>
						<Search aria-hidden='true' />
					</InputGroupAddon>
					<InputGroupInput
						type='search'
						aria-label={t('crm:leads.search')}
						placeholder={t('crm:leads.search')}
						value={list.search}
						onChange={(event) => list.setSearch(event.target.value)}
					/>
				</InputGroup>
				<LeadFiltersPopover
					filters={filters}
					canManage={canManage}
					onApply={applyFilters}
					onReset={() => list.setFilters({})}
				/>
			</div>

			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && data.data.length === 0 ? (
					<EmptyState
						icon={filtered ? SearchX : undefined}
						title={filtered ? t('crm:leads.noResults') : t('crm:leads.empty')}
					/>
				) : (
					<>
						<DataTable columns={columns} data={data?.data ?? []} getRowId={(row) => row.id} loading={isPending} />
						<PaginationControls meta={data?.meta} onPageChange={list.setPage} />
					</>
				)}
			</DataTableCard>

			{creating && (
				<LeadFormDialog lead={null} onClose={() => setCreating(false)} onSave={handleCreate} />
			)}
			{importing && (
				<LeadImportDialog
					onClose={() => setImporting(false)}
					onImported={() => {
						void queryClient.invalidateQueries({ queryKey: ['crm', 'leads'] });
						setImporting(false);
					}}
				/>
			)}
			<AlertDialog open={archiving !== null} onOpenChange={(open) => !open && setArchiving(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{t('crm:leads.archive')}</AlertDialogTitle>
						<AlertDialogDescription>
							{t('crm:leads.archiveConfirm', { name: archiving?.customer?.name ?? '' })}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{t('common:action.cancel')}</AlertDialogCancel>
						<AlertDialogAction
							disabled={submitting}
							onClick={() => archiving && void handleArchive(archiving)}
						>
							{t('crm:leads.archive')}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
