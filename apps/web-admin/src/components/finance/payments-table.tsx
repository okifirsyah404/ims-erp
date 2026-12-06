import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState } from '@/components/empty-state';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { ReasonDialog } from '@/components/procurement/reason-dialog';
import { toast } from '@/components/toast';
import {
	approvePayment,
	executePayment,
	paymentsQueryOptions,
	submitPayment,
	type TPayment,
	voidExecutedPayment,
	voidPayment,
} from '@/lib/finance-api';
import { formatAmount, formatBusinessDate } from '@/lib/format';
import { supplierCompaniesQueryOptions } from '@/lib/supplier-api';
import { usePermission } from '@/lib/use-permission';

const formatMoney = (minor: number) => formatAmount(minor);

/**
 * Workflow actions for one payment row (F4/F5/F7). Voiding a draft or a paid
 * (executed) payment asks for the reason in a dialog (F40, P7-6) instead of a
 * browser prompt; a refused void stays on that dialog.
 */
function PaymentRowActions({ payment }: { payment: TPayment }) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const canSubmit = usePermission('payment.submit');
	const canApprove = usePermission('payment.approve');

	const invalidate = () =>
		queryClient.invalidateQueries({ queryKey: ['payments'] });

	const act = useMutation({
		mutationFn: async (action: 'submit' | 'approve' | 'execute') => {
			if (action === 'submit') return submitPayment(payment.id);
			if (action === 'approve') return approvePayment(payment.id);
			return executePayment(payment.id);
		},
		onSuccess: async (_data, action) => {
			toast.success(
				action === 'submit'
					? t('finance:payments.submitted')
					: action === 'approve'
						? t('finance:payments.approved')
						: t('finance:payments.executed'),
			);
			await invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const [voiding, setVoiding] = useState<'draft' | 'executed' | null>(null);
	const voidAct = useMutation({
		mutationFn: async ({ executed, reason }: { executed: boolean; reason: string }) =>
			executed ? voidExecutedPayment(payment.id, reason) : voidPayment(payment.id, reason),
		onSuccess: async (_result, { executed }) => {
			toast.success(executed ? t('finance:payments.voidExecutedDone') : t('finance:payments.voided'));
			setVoiding(null);
			await invalidate();
		},
	});

	const isExecuted = payment.status === 'executed';

	return (
		<span className='flex justify-end gap-1'>
			{payment.status === 'draft' && canSubmit ? (
				<Button
					size='sm'
					variant='outline'
					disabled={act.isPending}
					onClick={() => void act.mutateAsync('submit')}
				>
					{t('finance:payments.submit')}
				</Button>
			) : null}
			{payment.status === 'submitted' && canApprove ? (
				<Button
					size='sm'
					variant='outline'
					disabled={act.isPending}
					onClick={() => void act.mutateAsync('approve')}
				>
					{t('finance:payments.approve')}
				</Button>
			) : null}
			{payment.status === 'approved' && canApprove ? (
				<Button
					size='sm'
					disabled={act.isPending}
					onClick={() => void act.mutateAsync('execute')}
				>
					{t('finance:payments.execute')}
				</Button>
			) : null}
			{!isExecuted && payment.status !== 'void' && canApprove ? (
				<Button size='sm' variant='ghost' disabled={voidAct.isPending} onClick={() => setVoiding('draft')}>
					{t('finance:payments.void')}
				</Button>
			) : null}
			{isExecuted && canApprove ? (
				<Button size='sm' variant='ghost' disabled={voidAct.isPending} onClick={() => setVoiding('executed')}>
					{t('finance:payments.voidExecuted')}
				</Button>
			) : null}
			{voiding ? (
				<ReasonDialog
					id={`payment-void-reason-${payment.id}`}
					title={voiding === 'executed' ? t('finance:payments.voidExecutedTitle') : t('finance:payments.cancelPayment')}
					description={voiding === 'executed' ? t('finance:payments.voidExecutedDescription') : undefined}
					label={t('finance:payments.voidPrompt')}
					confirmLabel={t('finance:payments.cancelPayment')}
					destructive
					onClose={() => setVoiding(null)}
					onConfirm={(reason) => voidAct.mutateAsync({ executed: voiding === 'executed', reason })}
				/>
			) : null}
		</span>
	);
}

/**
 * Paginated payment list with workflow actions, filtered by type. Customer
 * payments render on Receivables, supplier payments on Payables.
 */
export function PaymentsTable({
	paymentType,
	title,
	description,
	action,
}: {
	paymentType: 'customer_payment' | 'supplier_payment' | 'employee_payment';
	title: string;
	/** Usage hint under the title (RF-28–RF-34). */
	description?: string;
	/** Header action, e.g. "Pay supplier" on Payables (M09-3). */
	action?: ReactNode;
}) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const canRead = usePermission('payment.read');
	const [page, setPage] = useState(1);
	const isSupplier = paymentType === 'supplier_payment';

	const { data, isPending, isError, error } = useQuery({
		...paymentsQueryOptions({ page, limit: 20, paymentType }),
		placeholderData: (previous) => previous,
		enabled: canRead,
	});
	// M09-3: supplier names for the supplier column (same list the forms use).
	const suppliers = useQuery({
		...supplierCompaniesQueryOptions({ limit: 100 }),
		enabled: canRead && isSupplier,
	});
	const supplierNames = useMemo(
		() => new Map((suppliers.data?.data ?? []).map((row) => [row.id, `${row.code} — ${row.name}`])),
		[suppliers.data],
	);

	const columns = useMemo<ColumnDef<DataTableFeatures, TPayment, CellData>[]>(
		() => [
			{
				accessorKey: 'code',
				header: t('finance:common.code'),
				meta: { cellClassName: 'font-mono text-xs' },
			},
			{ accessorKey: 'paymentDate', header: t('finance:common.date'), cell: ({ row }) => formatBusinessDate(row.original.paymentDate, i18n.language) },
			...(isSupplier
				? ([
						{
							id: 'supplier',
							header: t('finance:aging.party.supplier'),
							cell: ({ row }) =>
								row.original.counterpartyId
									? (supplierNames.get(row.original.counterpartyId) ?? '—')
									: '—',
						},
					] satisfies ColumnDef<DataTableFeatures, TPayment, CellData>[])
				: []),
			{
				id: 'amount',
				header: () => (
					<span title={isSupplier ? t('finance:supplierPayment.grossColumnHint') : undefined}>
						{t('finance:common.amount')}
					</span>
				),
				meta: { align: 'right' },
				cell: ({ row }) => formatMoney(row.original.amount),
			},
			...(isSupplier
				? ([
						{
							id: 'withheld',
							header: () => (
								<span title={t('finance:supplierPayment.withheldColumnHint')}>
									{t('finance:supplierPayment.withheld')}
								</span>
							),
							meta: { align: 'right' },
							cell: ({ row }) => formatMoney(row.original.withholdingAmount ?? 0),
						},
						{
							id: 'net',
							header: () => (
								<span title={t('finance:supplierPayment.netColumnHint')}>
									{t('finance:supplierPayment.net')}
								</span>
							),
							meta: { align: 'right' },
							cell: ({ row }) => formatMoney(row.original.amount - (row.original.withholdingAmount ?? 0)),
						},
					] satisfies ColumnDef<DataTableFeatures, TPayment, CellData>[])
				: []),
			{
				id: 'method',
				header: t('finance:payments.method'),
				cell: ({ row }) =>
					t(`finance:payments.method.${row.original.paymentMethod}` as never),
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => (
					<Badge
						variant={
							row.original.status === 'executed'
								? 'secondary'
								: row.original.status === 'void'
									? 'outline'
									: 'destructive'
						}
					>
						{t(`finance:payments.status.${row.original.status}`)}
					</Badge>
				),
			},
			{
				id: 'actions',
				header: t('finance:common.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => <PaymentRowActions payment={row.original} />,
			},
		],
		[i18n.language, t, isSupplier, supplierNames],
	);

	if (!canRead) return null;

	return (
		<div className='space-y-3'>
			<DataTableCard title={title} description={description} action={action}>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && (data?.data.length ?? 0) === 0 ? (
					<EmptyState title={t('finance:payments.empty')} />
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
							onPageChange={setPage}
						/>
					</>
				)}
			</DataTableCard>
		</div>
	);
}
