import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { ArrowLeftRight, ArrowRightLeft, Info, Landmark, Pencil, Plus, Receipt, Undo2, Users } from 'lucide-react';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { toast } from '@/components/toast';
import {
	CashBankFormDialog,
	type TCashBankFormValues,
} from '@/components/finance/cash-bank-form-dialog';
import {
	CASH_TRANSFER_SOURCE,
	cashBankAccountsQueryOptions,
	cashBankTransactionsQueryOptions,
	createCashBankAccount,
	type TCashBankAccount,
	type TCashBankTransaction,
	reverseCashBankTransaction,
	updateCashBankAccount,
} from '@/lib/finance-api';
import { formatAmount, formatBusinessDate, formatDateTime } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';
import { useAccountLabels } from './account-picker';
import { CashBankMovementDialog } from './cash-bank-movement-dialog';
import { CashTransferDialog } from './cash-transfer-dialog';
import { GatewaySettlementDialog } from './gateway-settlement-dialog';
import { ReasonDialog } from './reason-dialog';
import { TaxPaymentDialog } from './tax-payment-dialog';

const PAGE_SIZE = 20;
const ACCOUNT_PAGE_SIZE = 20;

/** Cancellation reason bounds; the server enforces the same (M09-16). */
const REVERSAL_REASON_MIN = 10;
const REVERSAL_REASON_MAX = 500;

/** `source_type` of a manual movement, the only kind cancelled here. */
const MANUAL_SOURCE = 'cash_bank_transaction';

const formatMoney = (minor: number) => formatAmount(minor);

/** Literal label keys of the treasury account types (typed for `t`). */
const CASH_TYPE_KEYS = {
	bank: 'finance:accountType.bank',
	cash: 'finance:accountType.cash',
	ewallet: 'finance:accountType.ewallet',
	clearing: 'finance:accountType.clearing',
} as const;

/** Status badge label and its meaning + next step (RF-32). */
const MOVEMENT_STATUS = {
	draft: {
		label: 'finance:cashBank.status.draft',
		hint: 'finance:cashBank.statusHint.draft',
		variant: 'outline',
	},
	posted: {
		label: 'finance:cashBank.status.posted',
		hint: 'finance:cashBank.statusHint.posted',
		variant: 'secondary',
	},
	reversed: {
		label: 'finance:cashBank.status.reversed',
		hint: 'finance:cashBank.statusHint.reversed',
		variant: 'destructive',
	},
} as const;

/** Readable name of the document that produced a non-manual movement. */
const SOURCE_LABEL_KEYS: Record<string, 'finance:cashBank.source.payment' | 'finance:cashBank.source.receipt' | 'finance:cashBank.source.gatewaySettlement' | 'finance:cashBank.source.reconciliation' | 'finance:cashBank.source.taxPayment' | 'finance:cashBank.source.payrollPayment'> = {
	payment: 'finance:cashBank.source.payment',
	payment_void: 'finance:cashBank.source.payment',
	receipt: 'finance:cashBank.source.receipt',
	gateway_settlement: 'finance:cashBank.source.gatewaySettlement',
	gateway_settlement_fee: 'finance:cashBank.source.gatewaySettlement',
	bank_statement: 'finance:cashBank.source.reconciliation',
	tax_payment: 'finance:cashBank.source.taxPayment',
	ppn_settlement: 'finance:cashBank.source.taxPayment',
	payroll_payment: 'finance:cashBank.source.payrollPayment',
};

/**
 * Whether the page offers the cancel action: movements made in Cash & Bank
 * itself, i.e. manual ones and fund transfers (cancelled as one pair).
 * Rows written before M09-16 have no source; the server decides those from
 * their journal.
 */
const isCancellableHere = (row: TCashBankTransaction) =>
	row.sourceType === null ||
	row.sourceType === MANUAL_SOURCE ||
	row.sourceType === CASH_TRANSFER_SOURCE;

/** Cash & bank: accounts with GL links + movement ledger (F3). */
export function CashBankPage() {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const canRead = usePermission('cash_bank.read');
	const canCreate = usePermission('cash_bank.create');
	const canUpdate = usePermission('cash_bank.update');
	const canReverse = usePermission('cash_bank.reverse');
	const [reversing, setReversing] = useState<TCashBankTransaction | null>(null);
	const [settling, setSettling] = useState(false);
	const [payingTax, setPayingTax] = useState(false);
	const [payingPayroll, setPayingPayroll] = useState(false);

	const [creating, setCreating] = useState(false);
	const [editing, setEditing] = useState<TCashBankAccount | null>(null);
	const [movementOpen, setMovementOpen] = useState(false);
	const [transferOpen, setTransferOpen] = useState(false);
	const [page, setPage] = useState(1);
	const [accountPage, setAccountPage] = useState(1);
	const {
		data: accounts,
		isPending: accountsPending,
		isError: accountsError,
		error: accountsErr,
	} = useQuery({
		...cashBankAccountsQueryOptions(),
		enabled: canRead,
	});

	const { data: movements, isPending, isError, error } = useQuery({
		...cashBankTransactionsQueryOptions({ page, limit: PAGE_SIZE }),
		placeholderData: (previous) => previous,
		enabled: canRead,
	});

	const glAccountIds = useMemo(() => (accounts ?? []).map((row) => row.glAccountId), [accounts]);
	const glById = useAccountLabels(glAccountIds);

	const accountTotalPages = Math.max(
		1,
		Math.ceil((accounts?.length ?? 0) / ACCOUNT_PAGE_SIZE),
	);
	const safeAccountPage = Math.min(accountPage, accountTotalPages);
	const pagedAccounts = useMemo(
		() =>
			(accounts ?? []).slice(
				(safeAccountPage - 1) * ACCOUNT_PAGE_SIZE,
				safeAccountPage * ACCOUNT_PAGE_SIZE,
			),
		[accounts, safeAccountPage],
	);

	const invalidate = () => {
		void queryClient.invalidateQueries({ queryKey: ['cash-bank-accounts'] });
		void queryClient.invalidateQueries({ queryKey: ['cash-bank-transactions'] });
	};

	const createAccount = useMutation({
		mutationFn: (values: TCashBankFormValues) =>
			createCashBankAccount({
				code: values.code,
				name: values.name,
				accountType: values.accountType,
				bankName: values.bankName,
				accountNumber: values.accountNumber,
				accountHolder: values.accountHolder,
				invoiceUsage: values.invoiceUsage,
				isPrimary: values.isPrimary,
				openingBalance: values.openingBalance,
				glAccountId: values.glAccountId,
			}),
		onSuccess: async () => {
			toast.success(t('finance:cashBank.created'));
			setCreating(false);
			invalidate();
		},
	});

	const editAccount = useMutation({
		mutationFn: (values: TCashBankFormValues) =>
			updateCashBankAccount(editing?.id ?? '', {
				name: values.name,
				bankName: values.bankName,
				accountNumber: values.accountNumber,
				accountHolder: values.accountHolder,
				invoiceUsage: values.invoiceUsage,
				isPrimary: values.isPrimary,
				glAccountId: values.glAccountId,
			}),
		onSuccess: async () => {
			toast.success(t('finance:cashBank.updated'));
			setEditing(null);
			invalidate();
		},
	});

	const reverseMovement = useMutation({
		mutationFn: ({ id, reason }: { id: string; reason: string }) =>
			reverseCashBankTransaction(id, reason),
		onSuccess: async () => {
			toast.success(t('finance:cashBank.reverse.done'));
			setReversing(null);
			invalidate();
		},
	});

	const accountColumns = useMemo<
		ColumnDef<DataTableFeatures, TCashBankAccount, CellData>[]
	>(() => {
		const base: ColumnDef<DataTableFeatures, TCashBankAccount, CellData>[] = [
			{
				accessorKey: 'code',
				header: t('finance:common.code'),
				meta: { cellClassName: 'font-mono text-xs' },
			},
			{ accessorKey: 'name', header: t('finance:common.name') },
			{
				id: 'accountType',
				header: t('finance:cashBank.accountType'),
				cell: ({ row }) =>
					t(
						CASH_TYPE_KEYS[
							row.original.accountType as keyof typeof CASH_TYPE_KEYS
						] ?? 'finance:accountType.bank',
					),
			},
			{
				id: 'invoiceUsage',
				header: t('finance:cashBank.invoiceUsage'),
				cell: ({ row }) => {
					const usage = row.original.invoiceUsage;
					if (!usage) return t('finance:common.none');
					return (
						<Badge variant={row.original.isPrimary ? 'default' : 'outline'}>
							{usage === 'vat'
								? t('finance:cashBank.invoiceUsage.vat')
								: t('finance:cashBank.invoiceUsage.nonVat')}
						</Badge>
					);
				},
			},
			{
				id: 'currentBalance',
				header: t('finance:cashBank.currentBalance'),
				meta: { align: 'right' },
				cell: ({ row }) => formatMoney(row.original.currentBalance),
			},
			{
				id: 'glLink',
				header: t('finance:cashBank.glLink'),
				cell: ({ row }) => {
					const gl = row.original.glAccountId
						? glById.get(row.original.glAccountId)
						: null;
					return gl ? (
						<span className='font-mono text-xs'>
							{gl.code} — {gl.name}
						</span>
					) : (
						<span className='text-xs text-muted-foreground'>
							{t('finance:common.none')}
						</span>
					);
				},
			},
		];
		if (!canUpdate) return base;
		return [
			...base,
			{
				id: 'actions',
				header: t('finance:common.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('finance:common.actions')}
						disabled={editAccount.isPending}
						actions={[
							{
								key: 'edit',
								label: t('finance:cashBank.edit'),
								icon: Pencil,
								onSelect: () => setEditing(row.original),
							},
						]}
					/>
				),
			},
		];
	}, [canUpdate, editAccount.isPending, glById, t]);

	const accountById = useMemo(
		() => new Map((accounts ?? []).map((row) => [row.id, row])),
		[accounts],
	);

	const movementColumns = useMemo<
		ColumnDef<DataTableFeatures, TCashBankTransaction, CellData>[]
	>(
		() => [
			{ accessorKey: 'transactionDate', header: t('finance:cashBank.movementDate'), cell: ({ row }) => formatBusinessDate(row.original.transactionDate, i18n.language) },
			{
				id: 'code',
				header: t('finance:common.code'),
				meta: { cellClassName: 'font-mono text-xs' },
				cell: ({ row }) => row.original.code,
			},
			{
				id: 'account',
				header: () => (
					<span title={t('finance:cashBank.accountColumnHint')}>
						{t('finance:cashBank.account')}
					</span>
				),
				cell: ({ row }) => {
					const account = accountById.get(row.original.cashBankAccountId);
					return (
						<span className='flex flex-wrap items-center gap-1.5'>
							<span className='text-xs'>
								{account ? `${account.code} — ${account.name}` : t('finance:common.none')}
							</span>
							{row.original.sourceType === CASH_TRANSFER_SOURCE ? (
								<Badge variant='outline' title={t('finance:cashBank.transferBadgeHint')}>
									{t('finance:cashBank.transferBadge')}
								</Badge>
							) : null}
						</span>
					);
				},
			},
			{
				id: 'direction',
				header: `${t('finance:cashBank.direction.in')} / ${t('finance:cashBank.direction.out')}`,
				cell: ({ row }) => (
					<Badge variant={row.original.direction === 'in' ? 'secondary' : 'outline'}>
						{row.original.direction === 'in'
							? t('finance:cashBank.direction.in')
							: t('finance:cashBank.direction.out')}
					</Badge>
				),
			},
			{
				id: 'amount',
				header: t('finance:common.amount'),
				meta: { align: 'right' },
				cell: ({ row }) => formatMoney(row.original.amount),
			},
			{
				id: 'balanceAfter',
				header: () => (
					<span className='inline-flex items-center gap-1' title={t('finance:cashBank.balanceAfterHint')}>
						{t('finance:cashBank.balanceAfter')}
						<Info className='size-3.5 text-muted-foreground' aria-hidden />
					</span>
				),
				meta: { align: 'right' },
				cell: ({ row }) => formatMoney(row.original.balanceAfter),
			},
			{
				id: 'description',
				header: t('finance:common.description'),
				meta: { cellClassName: 'max-w-72 truncate' },
				cell: ({ row }) => row.original.description ?? t('finance:common.none'),
			},
			{
				id: 'status',
				header: t('finance:cashBank.status'),
				cell: ({ row }) => {
					const status = MOVEMENT_STATUS[row.original.status] ?? MOVEMENT_STATUS.posted;
					const detail =
						row.original.status === 'reversed' && row.original.reversalReason
							? t('finance:cashBank.reversedDetail', {
									when: row.original.reversedAt
										? formatDateTime(row.original.reversedAt, i18n.language)
										: t('finance:common.none'),
									reason: row.original.reversalReason,
								})
							: null;
					return (
						<Badge
							variant={status.variant}
							title={detail ? `${t(status.hint)}\n${detail}` : t(status.hint)}
						>
							{t(status.label)}
						</Badge>
					);
				},
			},
			...(canReverse
				? [
						{
							id: 'actions',
							header: t('finance:common.actions'),
							meta: { align: 'right' },
							cell: ({ row }) => {
								const movement = row.original;
								if (movement.status !== 'posted') {
									return <span className='text-xs text-muted-foreground'>—</span>;
								}
								if (!isCancellableHere(movement)) {
									const source = t(
										SOURCE_LABEL_KEYS[movement.sourceType ?? ''] ??
											'finance:cashBank.source.other',
									);
									return (
										<span
											className='text-xs text-muted-foreground'
											title={t('finance:cashBank.source.cancelAtHint', { source })}
										>
											{t('finance:cashBank.source.cancelAt', { source })}
										</span>
									);
								}
								return (
									<RowActions
										label={t('finance:common.actions')}
										disabled={reverseMovement.isPending}
										actions={[
											{
												key: 'reverse',
												label: t('finance:cashBank.reverse'),
												icon: Undo2,
												destructive: true,
												onSelect: () => setReversing(movement),
											},
										]}
									/>
								);
							},
						} satisfies ColumnDef<DataTableFeatures, TCashBankTransaction, CellData>,
					]
				: []),
		],
		[accountById, canReverse, i18n.language, reverseMovement.isPending, t],
	);

	if (!canRead) {
		return (
			<EmptyState icon={Landmark} title={t('finance:cashBank.title')} bordered />
		);
	}

	return (
		<div className='space-y-4'>
			<div className='flex items-start justify-between gap-4'>
				<div>
					<h1 className='text-xl font-semibold'>{t('finance:cashBank.title')}</h1>
					<p className='text-muted-foreground text-sm'>
						{t('finance:cashBank.description')}
					</p>
				</div>
			</div>
			{settling ? <GatewaySettlementDialog accounts={accounts ?? []} onClose={() => setSettling(false)} /> : null}
			{payingTax ? <TaxPaymentDialog accounts={accounts ?? []} onClose={() => setPayingTax(false)} /> : null}
			{payingPayroll ? <TaxPaymentDialog mode='payroll' accounts={accounts ?? []} onClose={() => setPayingPayroll(false)} /> : null}
			{movementOpen ? (
				<CashBankMovementDialog
					accounts={accounts ?? []}
					onClose={() => setMovementOpen(false)}
				/>
			) : null}
			{transferOpen ? (
				<CashTransferDialog
					accounts={accounts ?? []}
					onClose={() => setTransferOpen(false)}
				/>
			) : null}

			<Card>
				<CardHeader>
					<CardTitle>{t('finance:cashBank.title')}</CardTitle>
					{canCreate ? (
						<CardAction>
							<Button size='sm' onClick={() => setCreating(true)}>
								<Plus className='size-4' data-icon='inline-start' />
								{t('finance:cashBank.create')}
							</Button>
						</CardAction>
					) : null}
				</CardHeader>
				<CardContent>
					{accountsError ? (
						<ErrorState error={accountsErr} />
					) : !accountsPending && (accounts?.length ?? 0) === 0 ? (
						<EmptyState icon={Landmark} title={t('finance:cashBank.accountsEmpty')} />
					) : (
						<>
							<DataTable
								columns={accountColumns}
								data={pagedAccounts}
								loading={accountsPending}
								getRowId={(row) => row.id}
							/>
							<PaginationControls
								page={safeAccountPage}
								totalPages={accountTotalPages}
								onPageChange={setAccountPage}
							/>
						</>
					)}
				</CardContent>
			</Card>

			{canCreate ? (
				<div className='flex flex-col gap-3 sm:flex-row'>
					<Button
						variant='outline'
						className='h-auto flex-1 flex-col gap-2 px-5 py-4'
						onClick={() => setPayingTax(true)}
					>
						<Receipt className='size-5' />
						{t('finance:taxPayment.title')}
					</Button>
					<Button
						variant='outline'
						className='h-auto flex-1 flex-col gap-2 px-5 py-4'
						onClick={() => setPayingPayroll(true)}
					>
						<Users className='size-5' />
						{t('finance:payrollPayment.title')}
					</Button>
					<Button
						variant='outline'
						className='h-auto flex-1 flex-col gap-2 px-5 py-4'
						onClick={() => setSettling(true)}
					>
						<ArrowLeftRight className='size-5' />
						{t('finance:gatewaySettlement.title')}
					</Button>
				</div>
			) : null}



			<Card>
				<CardHeader>
					<CardTitle>{t('finance:cashBank.movements')}</CardTitle>
					<CardDescription>
						{t('finance:cashBank.glLinkRequired')} {t('finance:cashBank.movementsHelp')}
					</CardDescription>
					{canCreate ? (
						<CardAction className='flex gap-2'>
							<Button size='sm' variant='outline' onClick={() => setTransferOpen(true)}>
								<ArrowRightLeft className='size-4' data-icon='inline-start' />
								{t('finance:cashTransfer.title')}
							</Button>
							<Button size='sm' onClick={() => setMovementOpen(true)}>
								<Plus className='size-4' data-icon='inline-start' />
								{t('finance:cashBank.newMovement')}
							</Button>
						</CardAction>
					) : null}
				</CardHeader>
				<CardContent>
					{isError ? (
						<ErrorState error={error} />
					) : !isPending && (movements?.data.length ?? 0) === 0 ? (
						<EmptyState icon={Landmark} title={t('finance:cashBank.movementsEmpty')} />
					) : (
						<>
							<DataTable
								columns={movementColumns}
								data={movements?.data ?? []}
								loading={isPending}
								getRowId={(row) => row.id}
							/>
							<PaginationControls
								meta={movements?.meta}
								onPageChange={setPage}
							/>
						</>
					)}
				</CardContent>
			</Card>

			{creating ? (
				<CashBankFormDialog
					account={null}
					submitting={createAccount.isPending}
					formMessage={createAccount.error?.message ?? null}
					onClose={() => {
						setCreating(false);
						createAccount.reset();
					}}
					onSave={(values) => createAccount.mutate(values)}
				/>
			) : null}

			{reversing ? (
				<ReasonDialog
					title={t('finance:cashBank.reverse.title', { code: reversing.code })}
					description={
						reversing.sourceType === CASH_TRANSFER_SOURCE
							? t('finance:cashBank.reverse.transferDescription')
							: t('finance:cashBank.reverse.description')
					}
					confirmLabel={t('finance:cashBank.reverse.confirm')}
					minLength={REVERSAL_REASON_MIN}
					hint={t('finance:cashBank.reverse.reasonHint', {
						min: REVERSAL_REASON_MIN,
						max: REVERSAL_REASON_MAX,
					})}
					submitting={reverseMovement.isPending}
					formMessage={reverseMovement.error?.message ?? null}
					onClose={() => {
						setReversing(null);
						reverseMovement.reset();
					}}
					onConfirm={(reason) =>
						reverseMovement.mutate({ id: reversing.id, reason })
					}
				/>
			) : null}

			{editing ? (
				<CashBankFormDialog
					account={editing}
					submitting={editAccount.isPending}
					formMessage={editAccount.error?.message ?? null}
					onClose={() => {
						setEditing(null);
						editAccount.reset();
					}}
					onSave={(values) => editAccount.mutate(values)}
				/>
			) : null}
		</div>
	);
}
