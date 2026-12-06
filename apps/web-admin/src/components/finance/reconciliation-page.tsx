import { MoneyInput } from '@/components/money-input';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Field, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Landmark, Plus } from 'lucide-react';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { toast } from '@/components/toast';
import {
	addReconciliationItems,
	cashBankAccountsQueryOptions,
	closeReconciliation,
	matchReconciliationItem,
	cashBankTransactionsQueryOptions,
	reconcileReconciliation,
	reconciliationQueryOptions,
	reconciliationsQueryOptions,
	createStatementTransaction,
	type TBankReconciliation,
	type TBankReconciliationItem,
	toMinor,
} from '@/lib/finance-api';
import { formatAmount, formatBusinessDate } from '@/lib/format';
import { focusControl } from '@/lib/form-validation';
import { usePermission } from '@/lib/use-permission';
import { AccountCombobox } from './account-combobox';
import { POSTABLE_ACCOUNT_FILTER } from './account-picker';
import { ReconciliationDialog } from './reconciliation-dialog';
import { StatementImportPanel } from './statement-import-panel';

const formatMoney = (minor: number) => formatAmount(minor);

const statusKey = (status: string) =>
	`finance:reconciliation.status.${status}` as const;

/** Bank reconciliation: statement items, matching, reconcile gate (F6). */
export function ReconciliationPage() {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const canRead = usePermission('cash_bank.read');
	const canReconcile = usePermission('cash_bank.reconcile');

	const [selectedId, setSelectedId] = useState<string | null>(null);

	const [creating, setCreating] = useState(false);

	/* item form */
	const [statementReference, setStatementReference] = useState('');
	const [statementAmount, setStatementAmount] = useState('');
	const [itemError, setItemError] = useState<string | null>(null);

	const { data: page, isPending, isError, error } = useQuery({
		...reconciliationsQueryOptions({ page: 1, limit: 20 }),
		enabled: canRead,
	});

	const { data: accounts } = useQuery({
		...cashBankAccountsQueryOptions(),
		enabled: canReconcile,
	});

	// ERP-0143: the detail read carries the statement lines.
	const { data: detail } = useQuery({
		...reconciliationQueryOptions(selectedId ?? ''),
		enabled: canRead && selectedId != null,
	});
	const items: TBankReconciliationItem[] | undefined = detail?.items;

	const reconciliation = page?.data.find((row) => row.id === selectedId) ?? null;

	const columns = useMemo<ColumnDef<DataTableFeatures, TBankReconciliation, CellData>[]>(
		() => [
			{
				accessorKey: 'code',
				header: t('finance:common.code'),
				meta: { cellClassName: 'font-mono text-xs' },
			},
			{ accessorKey: 'reconciliationDate', header: t('finance:common.date'), cell: ({ row }) => formatBusinessDate(row.original.reconciliationDate, i18n.language) },
			{
				accessorKey: 'statementBalance',
				header: t('finance:reconciliation.statementBalance'),
				meta: { align: 'right' },
				cell: ({ row }) => formatMoney(row.original.statementBalance),
			},
			{
				accessorKey: 'bookBalance',
				header: t('finance:reconciliation.bookBalance'),
				meta: { align: 'right' },
				cell: ({ row }) => formatMoney(row.original.bookBalance),
			},
			{
				accessorKey: 'difference',
				header: t('finance:reconciliation.difference'),
				meta: { align: 'right' },
				cell: ({ row }) => formatMoney(row.original.difference),
			},
			{
				accessorKey: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => (
					<Badge
						variant={
							row.original.status === 'closed'
								? 'outline'
								: row.original.status === 'reconciled'
									? 'secondary'
									: 'destructive'
						}
					>
						{t(statusKey(row.original.status) as never)}
					</Badge>
				),
			},
			{
				id: 'items',
				header: t('finance:reconciliation.items'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<Button
						size='sm'
						variant='outline'
						onClick={() => {
							setItemError(null);
							setSelectedId(row.original.id);
						}}
					>
						{t('finance:reconciliation.items')}
					</Button>
				),
			},
		],
		[i18n.language, t],
	);

	const { data: movements } = useQuery({
		...cashBankTransactionsQueryOptions({
			page: 1,
			limit: 100,
			cashBankAccountId: reconciliation?.cashBankAccountId,
		}),
		enabled: canReconcile && reconciliation != null,
	});

	const invalidate = () => {
		void queryClient.invalidateQueries({ queryKey: ['reconciliations'] });
	};

	const addItems = useMutation({
		mutationFn: () =>
			addReconciliationItems(selectedId ?? '', [
				{
					statementReference: statementReference || null,
					statementAmount: statementAmount ? toMinor(statementAmount) : null,
				},
			]),
		onSuccess: async () => {
			toast.success(t('finance:reconciliation.itemsAdded'));
			setStatementReference('');
			setStatementAmount('');
			invalidate();
		},
	});

	const match = useMutation({
		mutationFn: (input: { itemId: string; cashBankTransactionId: string | null }) =>
			matchReconciliationItem(
				selectedId ?? '',
				input.itemId,
				input.cashBankTransactionId,
			),
		onSuccess: async () => {
			toast.success(t('finance:reconciliation.matchedDone'));
			invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const book = useMutation({
		mutationFn: (input: { itemId: string; accountId: string }) =>
			createStatementTransaction(selectedId ?? '', input.itemId, input.accountId),
		onSuccess: async () => {
			toast.success(t('finance:statement.booked'));
			invalidate();
			void queryClient.invalidateQueries({ queryKey: ['cash-bank-transactions'] });
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const reconcile = useMutation({
		mutationFn: () => reconcileReconciliation(selectedId ?? ''),
		onSuccess: async () => {
			toast.success(t('finance:reconciliation.reconciled'));
			invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const close = useMutation({
		mutationFn: () => closeReconciliation(selectedId ?? ''),
		onSuccess: async () => {
			toast.success(t('finance:reconciliation.closed'));
			invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	if (!canRead) {
		return (
			<EmptyState icon={Landmark} title={t('finance:reconciliation.title')} bordered />
		);
	}

	return (
		<div className='space-y-4'>
			<div>
				<h1 className='text-xl font-semibold'>{t('finance:reconciliation.title')}</h1>
				<p className='text-muted-foreground text-sm'>
					{t('finance:reconciliation.description')}
				</p>
			</div>


			<DataTableCard
				title={t('finance:reconciliation.title')}
				action={
					canReconcile ? (
						<Button size='sm' onClick={() => setCreating(true)}>
							<Plus className='size-4' data-icon='inline-start' />
							{t('finance:reconciliation.create')}
						</Button>
					) : null
				}
			>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && (page?.data.length ?? 0) === 0 ? (
					<EmptyState icon={Landmark} title={t('finance:reconciliation.empty')} />
				) : (
					<DataTable
						columns={columns}
						data={page?.data ?? []}
						loading={isPending}
						getRowId={(row) => row.id}
						rowClassName={(row) =>
							selectedId === row.id ? 'bg-muted/50' : undefined
						}
					/>
				)}
			</DataTableCard>

			{selectedId != null && reconciliation ? (
				<Card>
					<CardHeader>
						<CardTitle>
							{t('finance:reconciliation.items')} — {reconciliation.code}
						</CardTitle>
					</CardHeader>
					<CardContent className='space-y-3'>

					{canReconcile && (reconciliation.status === 'draft' || reconciliation.status === 'in_progress') ? (
						<StatementImportPanel
							reconciliationId={reconciliation.id}
							cashBankAccountId={reconciliation.cashBankAccountId}
							mapping={accounts?.find((account) => account.id === reconciliation.cashBankAccountId)?.statementMapping ?? null}
						/>
					) : null}

					{canReconcile && reconciliation.status !== 'closed' ? (
						// U-7f (P7-6): labelled fields; an empty amount is named on Add, not by disabling it.
						<form
							noValidate
							className='flex flex-col gap-2'
							onSubmit={(event) => {
								event.preventDefault();
								addItems.reset();
								const found = statementAmount
									? null
									: t('common:formError.required', { label: t('finance:reconciliation.statementAmount') });
								setItemError(found);
								if (found) return focusControl('recon-item-amount');
								addItems.mutate();
							}}
						>
							<FormErrorSummary items={[]} formMessage={addItems.error?.message ?? null} />
							<div className='flex flex-wrap items-start gap-2'>
								<Field className='w-56'>
									<FieldLabel htmlFor='recon-item-reference' optional>
										{t('finance:reconciliation.statementReference')}
									</FieldLabel>
									<Input
										id='recon-item-reference'
										value={statementReference}
										onChange={(event) => setStatementReference(event.target.value)}
									/>
								</Field>
								<Field className='w-48' data-invalid={itemError ? true : undefined}>
									<FieldLabel htmlFor='recon-item-amount' required>
										{t('finance:reconciliation.statementAmount')}
									</FieldLabel>
									<MoneyInput
										id='recon-item-amount'
										aria-invalid={Boolean(itemError)}
										value={statementAmount}
										onValueChange={setStatementAmount}
									/>
									{itemError && <FieldError>{itemError}</FieldError>}
								</Field>
								<Button type='submit' size='sm' variant='outline' className='mt-6' disabled={addItems.isPending}>
									{t('finance:reconciliation.addItems')}
								</Button>
							</div>
						</form>
					) : null}

					{(items?.length ?? 0) === 0 ? (
						<p className='text-muted-foreground text-sm'>{t('finance:common.empty')}</p>
					) : (
						<div className='space-y-1'>
							{items?.map((item) => (
								<div
									key={item.id}
									className='flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm'
								>
									<span>
										{item.statementDate ? <span className='text-muted-foreground mr-2 text-xs'>{formatBusinessDate(item.statementDate, i18n.language)}</span> : null}
										<span className='font-mono text-xs'>
											{item.statementReference ?? (item.description ? '' : item.id.slice(0, 8))}
										</span>{' '}
										{item.description ? <span className='mr-2'>{item.description}</span> : null}
										{item.direction === 'out' ? '−' : item.direction === 'in' ? '+' : ''}
										{item.statementAmount != null
											? formatMoney(item.statementAmount)
											: ''}
										{item.matchMethod ? (
											<span className='text-muted-foreground ml-2 text-xs'>
												{t(`finance:statement.method.${item.matchMethod}`)}
											</span>
										) : null}
									</span>
									<span className='flex items-center gap-2'>
										<Badge variant={item.isMatched ? 'secondary' : 'outline'}>
											{item.isMatched
												? t('finance:reconciliation.matched')
												: t('finance:reconciliation.unmatched')}
										</Badge>
										{canReconcile && !item.isMatched && reconciliation.status !== 'closed' ? (
											<Select
												value='none'
												disabled={match.isPending}
												onValueChange={(value: string | null) =>
													void match.mutateAsync({
														itemId: item.id,
														cashBankTransactionId: value == null || value === 'none' ? null : value,
													})
												}
											>
												<SelectTrigger className='w-56 text-xs'>
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													<SelectItem value='none'>
														{t('finance:reconciliation.match')}
													</SelectItem>
													{movements?.data.map((movement) => (
														<SelectItem key={movement.id} value={movement.id}>
															{formatBusinessDate(movement.transactionDate, i18n.language)}{' '}
															{movement.direction === 'in' ? '+' : '−'}
															{formatMoney(movement.amount)}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										) : null}
										{canReconcile && !item.isMatched && item.direction && reconciliation.status !== 'closed' ? (
											<AccountCombobox
												className='w-64 text-xs'
												value={null}
												filter={POSTABLE_ACCOUNT_FILTER}
												placeholder={t('finance:statement.bookAs')}
												ariaLabel={t('finance:statement.bookAs')}
												disabled={book.isPending}
												onChange={(account) => {
													if (account) void book.mutateAsync({ itemId: item.id, accountId: account.id });
												}}
											/>
										) : null}
									</span>
								</div>
							))}
						</div>
					)}

					{canReconcile ? (
						<div className='flex gap-2'>
							{reconciliation.status === 'draft' ||
							reconciliation.status === 'in_progress' ? (
								<Button
									size='sm'
									disabled={reconcile.isPending}
									onClick={() => void reconcile.mutateAsync()}
								>
									{t('finance:reconciliation.reconcile')}
								</Button>
							) : null}
							{reconciliation.status === 'reconciled' ? (
								<Button
									size='sm'
									variant='outline'
									disabled={close.isPending}
									onClick={() => void close.mutateAsync()}
								>
									{t('finance:reconciliation.close')}
								</Button>
							) : null}
						</div>
					) : null}
					</CardContent>
				</Card>
			) : null}
			{creating ? (
				<ReconciliationDialog accounts={accounts ?? []} onClose={() => setCreating(false)} />
			) : null}
		</div>
	);
}
