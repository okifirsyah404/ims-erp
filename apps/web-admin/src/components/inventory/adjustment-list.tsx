import { Link, useNavigate } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/lib/format';
import type { CellData, ColumnDef } from '@tanstack/react-table';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import type { TranslationKey } from '@ims-erp/locales';
import {
	adjustmentsQueryOptions,
	transitionAdjustment,
	type TAdjustmentStatus,
	type TStockAdjustment,
} from '@/lib/adjustment-api';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { Ban, Check, ClipboardList, Play, Plus, Send, X } from 'lucide-react';
import { RowActions } from '@/components/data-table/row-actions';
import { toast } from '@/components/toast';
import { usePermission } from '@/lib/use-permission';
import { OpeningImportButton } from '@/components/opening-import-button';

/** Badge emphasis per status: only `posted` actually moved stock. */
const STATUS_VARIANT: Record<
	TAdjustmentStatus,
	'default' | 'secondary' | 'outline'
> = {
	draft: 'outline',
	submitted: 'secondary',
	approved: 'secondary',
	rejected: 'outline',
	posted: 'default',
	cancelled: 'outline',
};

/**
 * The adjustment document list, with the workflow actions available per status.
 *
 * @remarks
 * The buttons offered here mirror the backend state machine
 * (`draft → submitted → approved|rejected → posted|cancelled`); the machine is
 * still authoritative, so an illegal edge is refused server-side no matter what
 * this table renders. Rendering only legal actions keeps the common path from
 * producing a predictable 422.
 */
export function AdjustmentList() {
	const { t, i18n } = useTranslation(['inventory', 'common']);
	const queryClient = useQueryClient();
	// Same permissions the backend guards each transition with.
	const canWrite = usePermission('stock_adjustment.create');
	const canApprove = usePermission('stock_adjustment.approve');
	const canPost = usePermission('stock_adjustment.post');
	const { data, isPending, isError, error } = useQuery(
		adjustmentsQueryOptions({ limit: 100 }),
	);

	const navigate = useNavigate();
	const confirm = useConfirm();
	// PH-ADJ: approving (prices), rejecting (reason) and posting (confirmation)
	// happen on the detail page, where those dialogs live.
	const openDetail = useCallback(
		(adjustmentId: string) => void navigate({ to: '/inventory/stock/adjustments/$adjustmentId', params: { adjustmentId } }),
		[navigate],
	);
	const transition = useMutation({
		mutationFn: ({
			id,
			action,
		}: {
			id: string;
			action: 'submit' | 'approve' | 'reject' | 'cancel' | 'post';
		}) => transitionAdjustment(id, action),
		onSuccess: (_data, { action }) => {
			// Confirm which edge of the state machine actually ran: the row's new
			// badge shows the result, but the action that produced it is not
			// obvious when several rows are in flight. Each key is spelled out
			// here (not looked up) so the compiler and the dead-key scan see it.
			switch (action) {
				case 'submit':
					toast.success(t('inventory:adjustmentActions.submitted'));
					break;
				case 'approve':
					toast.success(t('inventory:adjustmentActions.approved'));
					break;
				case 'reject':
					toast.success(t('inventory:adjustmentActions.rejected'));
					break;
				case 'cancel':
					toast.success(t('inventory:adjustmentActions.cancelled'));
					break;
				case 'post':
					toast.success(t('inventory:adjustmentActions.posted'));
					break;
			}
			// Posting writes ledger rows and moves balances, so every stock query
			// is stale — not just this list.
			void queryClient.invalidateQueries({ queryKey: ['stock'] });
		},
		onError: (mutationError) => {
			toast.error(mutationError.message);
		},
	});

	// U-2: submitting locks the draft and cancelling closes it, so both ask first.
	const confirmDraftAction = useCallback(
		async (adjustment: TStockAdjustment, action: 'submit' | 'cancel') => {
			const go = await confirm(
				action === 'submit'
					? {
							title: t('inventory:adjustmentActions.submitConfirmTitle', { code: adjustment.code }),
							description: t('inventory:adjustmentActions.submitConfirmBody'),
							confirmLabel: t('inventory:adjustmentActions.submit'),
						}
					: {
							title: t('inventory:adjustmentActions.cancelConfirmTitle', { code: adjustment.code }),
							description: t('inventory:adjustmentActions.cancelConfirmBody'),
							confirmLabel: t('inventory:adjustmentActions.cancel'),
							destructive: true,
						},
			);
			if (go) transition.mutate({ id: adjustment.id, action });
		},
		[confirm, t, transition],
	);

	const columns = useMemo<
		ColumnDef<DataTableFeatures, TStockAdjustment, CellData>[]
	>(
		() => [
			{
				accessorKey: 'code',
				header: t('inventory:adjustments.code'),
				meta: { cellClassName: 'font-mono text-xs' },
				cell: ({ row }) => (
					<Link
						to='/inventory/stock/adjustments/$adjustmentId'
						params={{ adjustmentId: row.original.id }}
						className='hover:underline'
					>
						{row.original.code}
					</Link>
				),
			},
			{
				id: 'type',
				header: t('inventory:adjustments.type'),
				cell: ({ row }) =>
					t(
						`inventory:adjustments.type.${row.original.adjustmentType}` as TranslationKey,
						{ defaultValue: row.original.adjustmentType },
					),
			},
			{
				id: 'status',
				header: t('inventory:adjustments.statusLabel'),
				cell: ({ row }) => (
					<Badge variant={STATUS_VARIANT[row.original.status]}>
						{t(
							`inventory:adjustments.status.${row.original.status}` as TranslationKey,
							{ defaultValue: row.original.status },
						)}
					</Badge>
				),
			},
			{
				id: 'requestedBy',
				header: t('inventory:adjustments.requestedBy'),
				meta: { cellClassName: 'text-xs text-muted-foreground' },
				cell: ({ row }) => (
					<span title={row.original.requestedBy ?? undefined}>{row.original.requestedByName ?? '—'}</span>
				),
			},
			{
				id: 'requestedAt',
				header: t('inventory:adjustments.requestedAt'),
				meta: { cellClassName: 'text-xs text-muted-foreground' },
				cell: ({ row }) => formatDateTime(row.original.requestedAt, i18n.language),
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('common:action.edit')}
						actions={[
							{
								key: 'submit',
								label: t('inventory:adjustmentActions.submit'),
								icon: Send,
								hidden: row.original.status !== 'draft' || !canWrite,
								disabled: transition.isPending,
								onSelect: () => void confirmDraftAction(row.original, 'submit'),
							},
							{
								key: 'cancel',
								label: t('inventory:adjustmentActions.cancel'),
								icon: Ban,
								hidden: row.original.status !== 'draft' || !canWrite,
								disabled: transition.isPending,
								onSelect: () => void confirmDraftAction(row.original, 'cancel'),
							},
							{
								key: 'approve',
								label: t('inventory:adjustmentActions.approve'),
								icon: Check,
								hidden: row.original.status !== 'submitted' || !canApprove,
								disabled: transition.isPending,
								onSelect: () =>
									openDetail(row.original.id),
							},
							{
								key: 'reject',
								label: t('inventory:adjustmentActions.reject'),
								icon: X,
								hidden: row.original.status !== 'submitted' || !canApprove,
								disabled: transition.isPending,
								onSelect: () =>
									openDetail(row.original.id),
							},
							{
								key: 'post',
								label: t('inventory:adjustmentActions.post'),
								icon: Play,
								hidden: row.original.status !== 'approved' || !canPost,
								disabled: transition.isPending,
								onSelect: () =>
									openDetail(row.original.id),
							},
						]}
					/>
				),
			},
		],
		[i18n.language, t, transition, canWrite, canApprove, canPost, openDetail, confirmDraftAction],
	);

	const rows = data?.data ?? [];

	return (
		<div className='space-y-4'>
			<div className='flex items-start justify-between gap-4'>
				<div>
					<h1 className='text-2xl font-semibold'>
						{t('inventory:adjustments.title')}
					</h1>
					<p className='text-sm text-muted-foreground'>
						{t('inventory:adjustments.description')}
					</p>
				</div>
				{canWrite ? (
					<div className='flex shrink-0 flex-wrap gap-2'>
						<OpeningImportButton kind='openingStock' onDone={() => void queryClient.invalidateQueries({ queryKey: ['stock'] })} />
						<Button render={<Link to='/inventory/stock/adjust' />}>
							<Plus data-icon='inline-start' />
							{t('inventory:adjustments.new')}
						</Button>
					</div>
				) : null}
			</div>

			{transition.isError ? (
				<p className='text-sm text-destructive'>{transition.error.message}</p>
			) : null}

			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && rows.length === 0 ? (
					<EmptyState icon={ClipboardList} title={t('inventory:adjustments.empty')} />
				) : (
					<DataTable
						columns={columns}
						data={rows}
						getRowId={(row) => row.id}
						loading={isPending}
						sortable
					/>
				)}
			</DataTableCard>
		</div>
	);
}


