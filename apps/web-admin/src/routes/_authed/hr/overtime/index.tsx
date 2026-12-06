import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CellData, ColumnDef } from '@tanstack/react-table';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Plus } from 'lucide-react';
import { MonthPicker } from '@ims-erp/ui/components/month-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { ServerSortHeader, type TServerSort } from '@/components/data-table/server-sort-header';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { OvertimeDialog } from '@/components/hr/overtime-dialog';
import { RequestActions } from '@/components/hr/request-actions';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { toast } from '@/components/toast';
import { authClient } from '@/lib/auth-client';
import { formatBusinessDate, todayBusinessDate } from '@/lib/format';
import {
	decideOvertime,
	overtimeQueryOptions,
	REQUEST_STATUS_VARIANT,
	REQUEST_STATUSES,
	type TOvertime,
	type TRequestStatus,
} from '@/lib/hr-records-api';
import { usePermission } from '@/lib/use-permission';
import { EmptyState, ErrorState } from '@/components/empty-state';

/** `/hr/overtime` — overtime recorded by HR and approved by someone else (M08). */
export const Route = createFileRoute('/_authed/hr/overtime/')({
	component: OvertimePage,
});

/** Server-side sort keys the overtime list whitelists (BE-1). */
type TOvertimeSort = 'workDate' | 'hours' | 'status' | 'createdAt';

function OvertimePage() {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();
	const canCreate = usePermission('overtime.create');
	const canApprove = usePermission('overtime.approve');
	const canReject = usePermission('overtime.reject');
	const canCancel = usePermission('overtime.cancel');
	const [page, setPage] = useState(1);
	const [sort, setSort] = useState<TServerSort<TOvertimeSort>>({ key: 'createdAt', order: 'desc' });
	const [status, setStatus] = useState<TRequestStatus | ''>('');
	const [period, setPeriod] = useState(todayBusinessDate().slice(0, 7));
	const [employeeFilter, setEmployeeFilter] = useState('');
	const onSort = (next: TServerSort<TOvertimeSort>) => {
		setSort(next);
		setPage(1);
	};
	const sortHeader = (title: string, key: TOvertimeSort) => () => (
		<ServerSortHeader title={title} sortKey={key} sort={sort} onSortChange={onSort} />
	);
	const { data, isPending, isError, error } = useQuery(
		overtimeQueryOptions({
			page,
			status: status || undefined,
			period: period || undefined,
			employeeId: employeeFilter || undefined,
			sort: sort.key,
			order: sort.order,
		}),
	);
	/** U-21: the overtime dialog: `null` closed, `'new'` recording, a row while editing it. */
	const [dialog, setDialog] = useState<TOvertime | 'new' | null>(null);
	const [busy, setBusy] = useState(false);
	const openEdit = useCallback((row: TOvertime) => setDialog(row), []);

	const run = useCallback(
		async (work: () => Promise<unknown>, done: string) => {
			setBusy(true);
			try {
				await work();
				await queryClient.invalidateQueries({ queryKey: ['hr'] });
				toast.success(done);
				return true;
			} catch (cause) {
				toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
				return false;
			} finally {
				setBusy(false);
			}
		},
		[queryClient, t],
	);

	const userId = session?.user.id;
	const columns = useMemo<ColumnDef<DataTableFeatures, TOvertime, CellData>[]>(
		() => [
			{
				id: 'employee',
				header: t('hr:field.employee'),
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.employee?.fullName ?? '—'}</div>
						<div className='text-xs text-muted-foreground'>{row.original.employee?.employeeCode}</div>
					</>
				),
			},
			{
				id: 'date',
				header: sortHeader(t('hr:field.date'), 'workDate'),
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => formatBusinessDate(row.original.workDate, i18n.language),
			},
			{
				id: 'hours',
				header: sortHeader(t('hr:overtime.hours'), 'hours'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				// U-21: the duration, with the times when they were recorded.
				cell: ({ row }) => {
					const total = Math.round(Number(row.original.hours) * 60);
					return (
						<>
							<div>{t('hr:overtime.durationShort', { hours: Math.floor(total / 60), minutes: total % 60 })}</div>
							{row.original.startTime && row.original.endTime && (
								<div className='text-xs text-muted-foreground'>
									{row.original.startTime}–{row.original.endTime}
								</div>
							)}
						</>
					);
				},
			},
			{
				id: 'reason',
				header: t('hr:field.reason'),
				meta: { cellClassName: 'max-w-64 truncate' },
				cell: ({ row }) => row.original.reason ?? '—',
			},
			{
				id: 'status',
				header: sortHeader(t('hr:field.status'), 'status'),
				cell: ({ row }) => (
					<Badge variant={REQUEST_STATUS_VARIANT[row.original.status]}>
						{t(`hr:request.status.${row.original.status}`)}
					</Badge>
				),
			},
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('hr:request.actions')}</span>,
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RequestActions
						document='overtime'
						status={row.original.status}
						recordedByMe={row.original.recordedBy === userId}
						canApprove={canApprove}
						canReject={canReject}
						canCancel={canCancel}
						canEdit={canCreate}
						onEdit={() => openEdit(row.original)}
						busy={busy}
						onAction={(action) =>
							void run(() => decideOvertime(row.original.id, action, null), t(`hr:request.done.${action}`))
						}
					/>
				),
			},
		],
		[busy, canApprove, canCancel, canCreate, canReject, i18n.language, openEdit, run, t, userId],
	);

	return (
		<div className='flex flex-col gap-6 p-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('hr:overtime.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('hr:overtime.description')}</p>
				</div>
				{canCreate && (
					<Button onClick={() => setDialog('new')}>
						<Plus className='size-4' data-icon='inline-start' />
						{t('hr:overtime.new')}
					</Button>
				)}
			</div>
			<div className='flex flex-wrap gap-2'>
				<Select
					value={status || 'all'}
					onValueChange={(value: string | null) => {
						setStatus(value === null || value === 'all' ? '' : (value as TRequestStatus));
						setPage(1);
					}}
				>
					<SelectTrigger aria-label={t('hr:field.status')}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='all'>{t('hr:request.allStatuses')}</SelectItem>
						{REQUEST_STATUSES.map((value) => (
							<SelectItem key={value} value={value}>
								{t(`hr:request.status.${value}`)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<EmployeeCombobox
					className='w-64'
					value={employeeFilter}
					allowAll={t('hr:field.employee')}
					onChange={(value) => {
						setEmployeeFilter(value);
						setPage(1);
					}}
				/>
				<MonthPicker
					className='w-44'
					aria-label={t('hr:attendance.period')}
					value={period}
					onChange={(value) => {
						setPeriod(value);
						setPage(1);
					}}
				/>
			</div>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && data.data.length === 0 ? (
					<EmptyState title={t('hr:overtime.empty')} />
				) : (
					<>
						<DataTable columns={columns} data={data?.data ?? []} getRowId={(row) => row.id} loading={isPending} />
						{data && data.meta.totalPages > 1 && (
							<PaginationControls meta={data.meta} onPageChange={setPage} />
						)}
					</>
				)}
			</DataTableCard>
			{dialog !== null && <OvertimeDialog overtime={dialog === 'new' ? null : dialog} onClose={() => setDialog(null)} />}
		</div>
	);
}
