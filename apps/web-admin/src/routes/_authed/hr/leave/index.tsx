import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CellData, ColumnDef } from '@tanstack/react-table';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Paperclip, Plus } from 'lucide-react';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel } from '@/components/form/field-label';
import { MonthPicker } from '@ims-erp/ui/components/month-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { ServerSortHeader, type TServerSort } from '@/components/data-table/server-sort-header';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { LeaveDialog } from '@/components/hr/leave-dialog';
import { RequestActions } from '@/components/hr/request-actions';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { toast } from '@/components/toast';
import { authClient } from '@/lib/auth-client';
import { formatBusinessDate } from '@/lib/format';
import {
	decideLeave,
	leaveAttachmentLink,
	leaveRequestsQueryOptions,
	REQUEST_STATUS_VARIANT,
	REQUEST_STATUSES,
	type TLeaveRequest,
	type TRequestStatus,
} from '@/lib/hr-records-api';
import { usePermission } from '@/lib/use-permission';
import { EmptyState, ErrorState } from '@/components/empty-state';

/**
 * `/hr/leave` — leave recorded by HR and approved by someone else (M08).
 *
 * @remarks
 * U-20: an employee search over the table, the actions as icons (RU-13), the
 * period as short dates, the attachment (doctor's letter, RU-14) on the row,
 * the wide record dialog (`LeaveDialog`) and a reason when an approved leave
 * is cancelled (D34).
 */
export const Route = createFileRoute('/_authed/hr/leave/')({
	component: LeavePage,
});

/** Server-side sort keys the leave list whitelists (BE-1). */
type TLeaveSort = 'startDate' | 'endDate' | 'days' | 'status' | 'createdAt';


function LeavePage() {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();
	const canCreate = usePermission('leave.create');
	const canApprove = usePermission('leave.approve');
	const canReject = usePermission('leave.reject');
	const canCancel = usePermission('leave.cancel');
	const [page, setPage] = useState(1);
	const [sort, setSort] = useState<TServerSort<TLeaveSort>>({ key: 'createdAt', order: 'desc' });
	const [status, setStatus] = useState<TRequestStatus | ''>('');
	const [period, setPeriod] = useState('');
	const [employeeFilter, setEmployeeFilter] = useState('');
	/** U-20 (D34): the approved leave being cancelled, waiting for its reason. */
	const [cancelling, setCancelling] = useState<TLeaveRequest | null>(null);
	const onSort = (next: TServerSort<TLeaveSort>) => {
		setSort(next);
		setPage(1);
	};
	const sortHeader = (title: string, key: TLeaveSort) => () => (
		<ServerSortHeader title={title} sortKey={key} sort={sort} onSortChange={onSort} />
	);
	const { data, isPending, isError, error } = useQuery(
		leaveRequestsQueryOptions({
			page,
			status: status || undefined,
			period: period || undefined,
			employeeId: employeeFilter || undefined,
			sort: sort.key,
			order: sort.order,
		}),
	);
	const [recording, setRecording] = useState(false);
	const [editing, setEditing] = useState<TLeaveRequest | null>(null);
	const [busy, setBusy] = useState(false);

	const act = useCallback(
		async (id: string, action: 'approve' | 'reject' | 'cancel', note: string | null = null) => {
			setBusy(true);
			try {
				await decideLeave(id, action, note);
				await queryClient.invalidateQueries({ queryKey: ['hr'] });
				toast.success(t(`hr:request.done.${action}`));
			} catch (cause) {
				toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
			} finally {
				setBusy(false);
			}
		},
		[queryClient, t],
	);

	const userId = session?.user.id;
	const columns = useMemo<ColumnDef<DataTableFeatures, TLeaveRequest, CellData>[]>(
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
				id: 'type',
				header: t('hr:leave.type'),
				cell: ({ row }) => (
					<>
						{row.original.leaveType?.name ?? '—'}
						{row.original.reason && (
							<div className='max-w-64 truncate text-xs text-muted-foreground'>{row.original.reason}</div>
						)}
						{(row.original.attachments ?? []).map((attachment) => (
							<button
								key={attachment.fileId}
								type='button'
								className='flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline'
								title={t('hr:leave.openAttachment')}
								onClick={() =>
									void leaveAttachmentLink(row.original.id, attachment.fileId)
										.then((link) => window.open(link.url, '_blank', 'noopener'))
										.catch((cause: Error) => toast.error(cause.message))
								}
							>
								<Paperclip className='size-3' aria-hidden />
								{attachment.fileName}
							</button>
						))}
					</>
				),
			},
			{
				id: 'start',
				// U-20 (D33): one Period column with short dates.
				header: sortHeader(t('hr:leave.period'), 'startDate'),
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) =>
					row.original.startDate === row.original.endDate
						? formatBusinessDate(row.original.startDate, i18n.language)
						: `${formatBusinessDate(row.original.startDate, i18n.language)} – ${formatBusinessDate(row.original.endDate, i18n.language)}`,
			},
			{
				accessorKey: 'days',
				header: sortHeader(t('hr:leave.days'), 'days'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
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
						status={row.original.status}
						recordedByMe={row.original.recordedBy === userId}
						canApprove={canApprove}
						canReject={canReject}
						canCancel={canCancel}
						canEdit={canCreate}
						busy={busy}
						onAction={(action) => (action === 'cancel' && row.original.status === 'approved' ? setCancelling(row.original) : void act(row.original.id, action))}
						onEdit={() => setEditing(row.original)}
					/>
				),
			},
		],
		[act, busy, canApprove, canCancel, canCreate, canReject, i18n.language, t, userId, sort],
	);

	return (
		<div className='flex flex-col gap-6 p-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('hr:leave.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('hr:leave.description')}</p>
				</div>
				{canCreate && (
					<Button onClick={() => setRecording(true)}>
						<Plus className='size-4' data-icon='inline-start' />
						{t('hr:leave.new')}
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
				{/* U-20 (D28): find an employee's requests by name or code. */}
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
					<EmptyState title={t('hr:leave.empty')} />
				) : (
					<>
						<DataTable columns={columns} data={data?.data ?? []} getRowId={(row) => row.id} loading={isPending} />
						{data && data.meta.totalPages > 1 && (
							<PaginationControls meta={data.meta} onPageChange={setPage} />
						)}
					</>
				)}
			</DataTableCard>
			{recording && <LeaveDialog onClose={() => setRecording(false)} />}
			{editing && <LeaveDialog key={editing.id} leave={editing} onClose={() => setEditing(null)} />}
			{cancelling && (
				<CancelLeaveDialog
					leave={cancelling}
					busy={busy}
					onClose={() => setCancelling(null)}
					onConfirm={async (reason) => {
						await act(cancelling.id, 'cancel', reason);
						setCancelling(null);
					}}
				/>
			)}
		</div>
	);
}

/**
 * Cancelling an approved leave (U-20, D34): its attendance days are removed,
 * so the dialog says so and asks why; the server refuses it without a reason.
 */
function CancelLeaveDialog({
	leave,
	busy,
	onClose,
	onConfirm,
}: {
	leave: TLeaveRequest;
	busy: boolean;
	onClose: () => void;
	onConfirm: (reason: string) => Promise<void>;
}) {
	const { t } = useTranslation(['hr', 'common']);
	const [reason, setReason] = useState('');
	const [error, setError] = useState<string | null>(null);
	return (
		<Dialog open onOpenChange={(next) => !next && onClose()}>
			<DialogContent className='sm:max-w-lg'>
				<form
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						if (!reason.trim()) {
							setError(t('common:formError.required', { label: t('hr:leave.cancelReason') }));
							return;
						}
						void onConfirm(reason.trim());
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('hr:leave.cancelTitle', { name: leave.employee?.fullName ?? '' })}</DialogTitle>
					</DialogHeader>
					<FieldGroup className='py-4'>
						<p className='text-sm text-muted-foreground'>{t('hr:leave.cancelDescription', { days: leave.days })}</p>
						<Field data-invalid={error ? true : undefined}>
							<FieldLabel htmlFor='leave-cancel-reason' required>
								{t('hr:leave.cancelReason')}
							</FieldLabel>
							<Textarea id='leave-cancel-reason' rows={3} maxLength={1000} aria-invalid={Boolean(error)} value={reason} onChange={(event) => setReason(event.target.value)} />
							{error ? <FieldError>{error}</FieldError> : <FieldDescription>{t('hr:leave.cancelReasonHint')}</FieldDescription>}
						</Field>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' variant='destructive' disabled={busy}>
							{t('hr:request.cancel')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
