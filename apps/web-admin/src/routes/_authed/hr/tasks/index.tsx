import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CellData, ColumnDef } from '@tanstack/react-table';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Ban, Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { ServerSortHeader, type TServerSort } from '@/components/data-table/server-sort-header';

/** Server-side sort keys the HR task list whitelists (BE-1). */
type TTaskSort = 'title' | 'status' | 'dueDate' | 'createdAt';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { TaskFormDialog } from '@/components/hr/task-form-dialog';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { toast } from '@/components/toast';
import { formatBusinessDate, todayBusinessDate } from '@/lib/format';
import { useConfirm } from '@/components/confirm-dialog';
import {
	isOpenTask,
	removeTask,
	setTaskStatus,
	TASK_STATUSES,
	tasksQueryOptions,
	type TTask,
	type TTaskStatus,
} from '@/lib/task-api';
import { usePermission } from '@/lib/use-permission';
import { EmptyState, ErrorState } from '@/components/empty-state';

/**
 * `/hr/tasks` — simple tasks for employees outside projects (M08).
 *
 * @remarks
 * U-15: add and edit open the shared wide two-column `TaskFormDialog` (RU-8);
 * the same dialog adds a task from an employee's detail page (RU-9). WA-6-1
 * (ADR-0035): the API is the task module's `/tasks` (`lib/task-api.ts`); the
 * page keeps showing the tasks outside projects (`hasProject=false`), as before.
 */
export const Route = createFileRoute('/_authed/hr/tasks/')({
	component: TasksPage,
});

const STATUS_VARIANT: Record<TTaskStatus, 'default' | 'secondary' | 'outline'> = {
	todo: 'secondary',
	in_progress: 'secondary',
	done: 'default',
	cancelled: 'outline',
};

function TasksPage() {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const canCreate = usePermission('task.create');
	const canUpdate = usePermission('task.update');
	const [page, setPage] = useState(1);
	const [sort, setSort] = useState<TServerSort<TTaskSort>>({ key: 'createdAt', order: 'desc' });
	const [status, setStatus] = useState<TTaskStatus | ''>('todo');
	const [employeeFilter, setEmployeeFilter] = useState('');
	const onSort = (next: TServerSort<TTaskSort>) => {
		setSort(next);
		setPage(1);
	};
	const sortHeader = (title: string, key: TTaskSort) => () => (
		<ServerSortHeader title={title} sortKey={key} sort={sort} onSortChange={onSort} />
	);
	const { data, isPending, isError, error } = useQuery(
		tasksQueryOptions({
			page,
			hasProject: false,
			status: status || undefined,
			assigneeEmployeeId: employeeFilter || undefined,
			sort: sort.key,
			order: sort.order,
		}),
	);
	/** The task dialog: `null` closed, `'new'` adding, a task while editing it. */
	const [dialog, setDialog] = useState<TTask | 'new' | null>(null);
	const confirm = useConfirm();
	const [busy, setBusy] = useState(false);
	const today = todayBusinessDate();

	const openEdit = useCallback((task: TTask) => setDialog(task), []);

	const run = useCallback(
		async (work: () => Promise<unknown>, done: string) => {
			setBusy(true);
			try {
				await work();
				await queryClient.invalidateQueries({ queryKey: ['tasks'] });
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

	const columns = useMemo<ColumnDef<DataTableFeatures, TTask, CellData>[]>(
		() => [
			{
				id: 'title',
				header: sortHeader(t('hr:tasks.taskTitle'), 'title'),
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.title}</div>
						{row.original.description && (
							<div className='max-w-96 truncate text-xs text-muted-foreground'>{row.original.description}</div>
						)}
					</>
				),
			},
			{
				id: 'employee',
				header: t('hr:field.employee'),
				cell: ({ row }) => row.original.assignee?.name ?? '—',
			},
			{
				id: 'due',
				header: sortHeader(t('hr:tasks.due'), 'dueDate'),
				cell: ({ row }) => (
					<span
						className={
							isOpenTask(row.original.status) && row.original.dueDate && row.original.dueDate < today
								? 'text-destructive'
								: undefined
						}
					>
						{formatBusinessDate(row.original.dueDate, i18n.language)}
					</span>
				),
			},
			{
				id: 'status',
				header: sortHeader(t('hr:field.status'), 'status'),
				cell: ({ row }) => (
					<Badge variant={STATUS_VARIANT[row.original.status]}>{t(`hr:taskStatus.${row.original.status}`)}</Badge>
				),
			},
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('hr:tasks.actions')}</span>,
				meta: { align: 'right', cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => (
					<RowActions
						label={t('hr:tasks.actions')}
						disabled={busy}
						actions={[
							{
								key: 'edit',
								label: t('hr:tasks.edit'),
								icon: Pencil,
								hidden: !canUpdate,
								onSelect: () => openEdit(row.original),
							},
							{
								key: 'done',
								label: t('hr:tasks.markDone'),
								icon: Check,
								hidden: !(canUpdate && isOpenTask(row.original.status)),
								onSelect: () =>
									void run(() => setTaskStatus(row.original.id, 'done'), t('hr:taskStatus.done')),
							},
							{
								key: 'cancel',
								label: t('hr:tasks.cancel'),
								icon: Ban,
								destructive: true,
								hidden: !(canUpdate && isOpenTask(row.original.status)),
								onSelect: () =>
									void run(() => setTaskStatus(row.original.id, 'cancelled'), t('hr:taskStatus.cancelled')),
							},
							{
								key: 'reopen',
								label: t('hr:tasks.reopen'),
								icon: RotateCcw,
								hidden: !(canUpdate && !isOpenTask(row.original.status)),
								onSelect: () =>
									void run(() => setTaskStatus(row.original.id, 'todo'), t('hr:taskStatus.todo')),
							},
							{
								key: 'delete',
								label: t('hr:tasks.delete'),
								icon: Trash2,
								destructive: true,
								hidden: !canUpdate,
								onSelect: async () => {
									if (await confirm({ title: t('hr:tasks.deleteConfirm', { title: row.original.title }), destructive: true })) {
										void run(() => removeTask(row.original.id), t('hr:tasks.deleted'));
									}
								},
							},
						]}
					/>
				),
			},
		],
		[busy, canUpdate, confirm, i18n.language, openEdit, run, t, today],
	);

	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('hr:tasks.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('hr:tasks.description')}</p>
				</div>
				{canCreate && (
					<Button onClick={() => setDialog('new')}>
						<Plus className='size-4' data-icon='inline-start' />
						{t('hr:tasks.new')}
					</Button>
				)}
			</div>
			<div className='flex flex-wrap gap-2'>
				<Select
					value={status || 'all'}
					onValueChange={(value: string | null) => {
						setStatus(value === null || value === 'all' ? '' : (value as TTaskStatus));
						setPage(1);
					}}
				>
					<SelectTrigger aria-label={t('hr:field.status')}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='all'>{t('hr:tasks.allStatuses')}</SelectItem>
						{TASK_STATUSES.map((value) => (
							<SelectItem key={value} value={value}>
								{t(`hr:taskStatus.${value}`)}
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
			</div>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && data.data.length === 0 ? (
					<EmptyState title={t('hr:tasks.empty')} />
				) : (
					<>
						<DataTable columns={columns} data={data?.data ?? []} getRowId={(task) => task.id} loading={isPending} />
						{data && data.meta.totalPages > 1 && (
							<PaginationControls meta={data.meta} onPageChange={setPage} />
						)}
					</>
				)}
			</DataTableCard>
			{dialog !== null && <TaskFormDialog task={dialog === 'new' ? null : dialog} onClose={() => setDialog(null)} />}
		</div>
	);
}
