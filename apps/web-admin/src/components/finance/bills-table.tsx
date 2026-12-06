import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState } from '@/components/empty-state';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Ban, Check, Plus } from 'lucide-react';
import { ServerSortHeader, type TServerSort } from '@/components/data-table/server-sort-header';
import { useListState } from '@/lib/list-state-store';

/** Server-side sort keys the supplier-bill list whitelists (BE-1). */
type TBillSort = 'code' | 'billDate' | 'dueDate' | 'grandTotal' | 'outstandingTotal' | 'status' | 'createdAt';
import { RowActions } from '@/components/data-table/row-actions';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { useConfirm } from '@/components/confirm-dialog';
import { toast } from '@/components/toast';
import {
	billsQueryOptions,
	cancelBill,
	recordBill,
	type TSupplierBill,
} from '@/lib/finance-api';
import { formatAmount, formatBusinessDate } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';
import { accountLabel, useAccountLabels } from './account-picker';
import { BillFormDialog } from './bill-form-dialog';
import { BillFromOrderForm } from './bill-from-order-form';

const formatMoney = (minor: number) => formatAmount(minor);

/** Supplier bills: create draft, record (post AP), cancel draft (F5). */
export function BillsTable() {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const confirm = useConfirm();
	const queryClient = useQueryClient();
	const canRead = usePermission('bill.read');
	const canCreate = usePermission('bill.create');
	const canRecord = usePermission('bill.record');

	const [showForm, setShowForm] = useState(false);
	const [showFromOrder, setShowFromOrder] = useState(false);
	const list = useListState('finance.bills', { limit: 20 });
	const onSort = (next: TServerSort<TBillSort>) => list.setSort(next.key, next.order);
	const sortHeader = (title: string, key: TBillSort) => () => (
		<ServerSortHeader
			title={title}
			sortKey={key}
			sort={{ key: list.sort as TBillSort, order: list.order }}
			onSortChange={onSort}
		/>
	);

	const { data, isPending, isError, error } = useQuery({
		...billsQueryOptions({
			page: list.page,
			limit: list.limit,
			sort: list.sort as TBillSort,
			order: list.order,
		}),
		placeholderData: (previous) => previous,
		enabled: canRead,
	});

	const expenseAccountIds = useMemo(() => (data?.data ?? []).map((row) => row.expenseAccountId), [data]);
	const expenseAccounts = useAccountLabels(expenseAccountIds);

	const invalidate = () =>
		queryClient.invalidateQueries({ queryKey: ['bills'] });

	const record = useMutation({
		mutationFn: (id: string) => recordBill(id),
		onSuccess: async () => {
			toast.success(t('finance:bills.recorded'));
			await invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const cancel = useMutation({
		mutationFn: (id: string) => cancelBill(id),
		onSuccess: async () => {
			toast.success(t('finance:bills.cancelled'));
			await invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const columns = useMemo<ColumnDef<DataTableFeatures, TSupplierBill, CellData>[]>(
		() => [
			{
				id: 'code',
				header: sortHeader(t('finance:common.code'), 'code'),
				meta: { cellClassName: 'font-mono text-xs' },
				cell: ({ row }) => (
					<>
						{row.original.code}
						{row.original.supplierInvoiceNumber ? (
							<div className='font-sans text-muted-foreground'>
								{row.original.supplierInvoiceNumber}
							</div>
						) : null}
					</>
				),
			},
			{ accessorKey: 'billDate', header: sortHeader(t('finance:bills.billDate'), 'billDate'), cell: ({ row }) => formatBusinessDate(row.original.billDate, i18n.language) },
			{ accessorKey: 'dueDate', header: sortHeader(t('finance:bills.dueDate'), 'dueDate'), cell: ({ row }) => formatBusinessDate(row.original.dueDate, i18n.language) },
			{
				id: 'grandTotal',
				header: t('finance:bills.grandTotal'),
				meta: { align: 'right' },
				cell: ({ row }) => formatMoney(row.original.grandTotal),
			},
			{
				id: 'paidTotal',
				header: t('finance:bills.paid'),
				meta: { align: 'right' },
				cell: ({ row }) => formatMoney(row.original.paidTotal),
			},
			{
				id: 'outstandingTotal',
				header: t('finance:bills.outstanding'),
				meta: { align: 'right' },
				cell: ({ row }) => formatMoney(row.original.outstandingTotal),
			},
			{
				id: 'expenseAccount',
				header: () => (
					<span title={t('finance:bills.expenseAccountColumnHint')}>{t('finance:bills.expenseAccount')}</span>
				),
				cell: ({ row }) => {
					const id = row.original.expenseAccountId;
					const account = id ? expenseAccounts.get(id) : undefined;
					if (!id) {
						return <span className='text-muted-foreground text-xs'>{t('finance:bills.expenseAccountDefault')}</span>;
					}
					return <span className='font-mono text-xs'>{account ? accountLabel(account) : id}</span>;
				},
			},
			{
				id: 'status',
				header: sortHeader(t('finance:common.status'), 'status'),
				cell: ({ row }) => (
					<Badge
						variant={
							row.original.status === 'paid'
								? 'secondary'
								: row.original.status === 'void'
									? 'outline'
									: row.original.status === 'overdue'
										? 'destructive'
										: 'outline'
						}
					>
						{t(`finance:bills.status.${row.original.status}`)}
					</Badge>
				),
			},
			{
				id: 'actions',
				header: t('finance:common.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => {
					const editable = row.original.status === 'draft' && canRecord;
					return (
						<RowActions
							label={t('finance:common.actions')}
							actions={[
								{
									key: 'record',
									label: t('finance:bills.record'),
									icon: Check,
									disabled: record.isPending,
									hidden: !editable,
									onSelect: () => void record.mutateAsync(row.original.id),
								},
								{
									key: 'cancel',
									label: t('finance:bills.cancel'),
									icon: Ban,
									destructive: true,
									disabled: cancel.isPending,
									hidden: !editable,
									onSelect: async () => {
										if (
											await confirm({
												title: t('finance:bills.cancelConfirm'),
												confirmLabel: t('finance:bills.cancel'),
												destructive: true,
											})
										) {
											void cancel.mutateAsync(row.original.id);
										}
									},
								},
							]}
						/>
					);
				},
			},
		],
		[
			cancel,
			canRecord,
			confirm,
			expenseAccounts,
			record,
			i18n.language,
			t,
			list.sort,
			list.order,
		],
	);

	if (!canRead) return null;

	const createActions = canCreate ? (
		<div className='flex gap-2'>
			<Button size='sm' variant='outline' onClick={() => setShowFromOrder(true)}>
				<Plus className='size-4' data-icon='inline-start' />
				{t('finance:bills.fromOrder.open')}
			</Button>
			<Button size='sm' onClick={() => setShowForm(true)}>
				<Plus className='size-4' data-icon='inline-start' />
				{t('finance:bills.create')}
			</Button>
		</div>
	) : null;

	return (
		<div className='space-y-3'>
			{canCreate && showFromOrder ? (
				<BillFromOrderForm onDone={() => setShowFromOrder(false)} />
			) : null}

			<DataTableCard title={t('finance:bills.title')} action={createActions}>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && (data?.data.length ?? 0) === 0 ? (
					<EmptyState title={t('finance:bills.empty')} />
				) : (
					<>
						<DataTable
							columns={columns}
							data={data?.data ?? []}
							loading={isPending}
							getRowId={(row) => row.id}
						/>
						<PaginationControls
							meta={data?.meta}
							onPageChange={list.setPage}
						/>
					</>
				)}
			</DataTableCard>
			{showForm ? <BillFormDialog onClose={() => setShowForm(false)} /> : null}
		</div>
	);
}
