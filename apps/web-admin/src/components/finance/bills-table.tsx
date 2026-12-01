import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState } from '@/components/empty-state';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Ban, Check, Plus } from 'lucide-react';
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
import { formatAmount } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';
import { accountLabel, useAccountLabels } from './account-picker';
import { BillFormDialog } from './bill-form-dialog';
import { BillFromOrderForm } from './bill-from-order-form';

const formatMoney = (minor: number) => formatAmount(minor);

/** Supplier bills: create draft, record (post AP), cancel draft (F5). */
export function BillsTable() {
	const { t } = useTranslation(['finance', 'common']);
	const confirm = useConfirm();
	const queryClient = useQueryClient();
	const canRead = usePermission('bill.read');
	const canCreate = usePermission('bill.create');
	const canRecord = usePermission('bill.record');

	const [page, setPage] = useState(1);
	const [showForm, setShowForm] = useState(false);
	const [showFromOrder, setShowFromOrder] = useState(false);

	const { data, isPending, isError, error } = useQuery({
		...billsQueryOptions({ page, limit: 20 }),
		placeholderData: (previous) => previous,
		enabled: canRead,
	});

	const expenseAccountIds = useMemo(() => (data?.rows ?? []).map((row) => row.expenseAccountId), [data]);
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
				header: t('finance:common.code'),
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
			{ accessorKey: 'billDate', header: t('finance:bills.billDate') },
			{ accessorKey: 'dueDate', header: t('finance:bills.dueDate') },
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
				header: t('finance:common.status'),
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
				header: () => <span className='sr-only'>{t('finance:common.actions')}</span>,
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
			t,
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
				) : !isPending && (data?.rows.length ?? 0) === 0 ? (
					<EmptyState title={t('finance:bills.empty')} />
				) : (
					<>
						<DataTable
							columns={columns}
							data={data?.rows ?? []}
							loading={isPending}
							getRowId={(row) => row.id}
						/>
						<PaginationControls
							page={page}
							totalPages={data?.pagination.totalPages ?? 1}
							onPageChange={setPage}
						/>
					</>
				)}
			</DataTableCard>
			{showForm ? <BillFormDialog onClose={() => setShowForm(false)} /> : null}
		</div>
	);
}
