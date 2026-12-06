import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Field } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Card,
	CardAction,
	CardContent,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { CalendarCheck, CircleCheck, CircleX, Lock, LockOpen } from 'lucide-react';
import { RowActions } from '@/components/data-table/row-actions';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { toast } from '@/components/toast';
import {
	runDeferredRevenue,
	settlePpn,
	closeChecklistQueryOptions,
	periodsQueryOptions,
	transitionPeriod,
	type TPeriod,
} from '@/lib/finance-api';
import { formatAmount, formatBusinessDate } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';
import { MonthSelect } from './month-select';
import { PeriodDialog } from './period-dialog';
import { PeriodReopenDialog } from './period-reopen-dialog';

const currentYear = () => new Date().getFullYear();
const currentMonth = () => new Date().getMonth() + 1;

const statusKey = (status: string) =>
	`finance:periods.status.${status}` as const;

/**
 * Pre-close checklist labels by the server's stable item `key` (M09-4); the
 * server's English `label` is the fallback for a key added later.
 */
const checklistLabelKey = {
	draft_invoices: 'finance:closing.item.draft_invoices',
	pending_payments: 'finance:closing.item.pending_payments',
	draft_bills: 'finance:closing.item.draft_bills',
	open_reconciliations: 'finance:closing.item.open_reconciliations',
	posted_entries: 'finance:closing.item.posted_entries',
} as const;

/** Badge tooltip: meaning and next step of each period status (RF-32, M09-4). */
const statusHintKey = {
	open: 'finance:periods.statusHint.open',
	closed: 'finance:periods.statusHint.closed',
	locked: 'finance:periods.statusHint.locked',
} as const;

/** Period closing: advisory checklist + close/lock transitions (F2/F7). */
export function ClosingPage() {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const canRead = usePermission('accounting_period.read');
	// ERP-0167: opening a month needs `accounting_period:create` (owner, finance).
	const canCreatePeriod = usePermission('accounting_period.create');
	const canClose = usePermission('accounting_period.close');
	const canReopen = usePermission('accounting_period.reopen');

	const [yearInput, setYearInput] = useState(String(currentYear()));
	const [monthInput, setMonthInput] = useState(currentMonth());
	const [applied, setApplied] = useState({ year: currentYear(), month: currentMonth() });
	const [creatingPeriod, setCreatingPeriod] = useState(false);
	// M09-4: reopening asks for a reason first.
	const [reopening, setReopening] = useState<TPeriod | null>(null);
	const confirm = useConfirm();

	const { data: checklist } = useQuery({
		...closeChecklistQueryOptions(applied.year, applied.month),
		enabled: canClose,
	});

	const { data: periods, isPending, isError, error } = useQuery({
		...periodsQueryOptions({ page: 1, limit: 24 }),
		enabled: canRead,
	});

	const invalidate = () => {
		void queryClient.invalidateQueries({ queryKey: ['periods'] });
		void queryClient.invalidateQueries({ queryKey: ['close-checklist'] });
	};

	const canAmortise = usePermission('journal.post');
	const amortise = useMutation({
		mutationFn: () => runDeferredRevenue(applied.year, applied.month),
		onSuccess: (result) => {
			toast.success(
				t('finance:closing.deferredRevenueDone', {
					entries: result.entries,
					amount: formatAmount(result.amount),
				}),
			);
			invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const ppn = useMutation({
		mutationFn: () => settlePpn(applied.year, applied.month),
		onSuccess: (result) => {
			toast.success(
				t('finance:closing.ppnSettled', {
					output: formatAmount(result.output),
					input: formatAmount(result.input),
					net: formatAmount(result.net),
				}),
			);
			invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const transition = useMutation({
		mutationFn: (input: { id: string; to: 'closed' | 'locked' | 'open' }) =>
			transitionPeriod(input.id, input.to),
		onSuccess: async () => {
			toast.success(t('finance:periods.transitioned'));
			invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	// U-2: closing, locking and settling PPN change what can still be posted, so ask first.
	const confirmTransition = async (period: TPeriod, to: 'closed' | 'locked') => {
		const go = await confirm(
			to === 'closed'
				? {
						title: t('finance:periods.closeConfirm.title', { code: period.code }),
						description: t('finance:periods.closeConfirm.description'),
						confirmLabel: t('finance:periods.transition.closed'),
						destructive: true,
					}
				: {
						title: t('finance:periods.lockConfirm.title', { code: period.code }),
						description: t('finance:periods.lockConfirm.description'),
						confirmLabel: t('finance:periods.transition.locked'),
						destructive: true,
					},
		);
		if (go) await transition.mutateAsync({ id: period.id, to });
	};
	const confirmSettlePpn = async () => {
		const go = await confirm({
			title: t('finance:closing.settlePpnConfirm.title', {
				period: `${String(applied.month).padStart(2, '0')}/${applied.year}`,
			}),
			description: t('finance:closing.settlePpnConfirm.description'),
			confirmLabel: t('finance:closing.settlePpn'),
		});
		if (go) await ppn.mutateAsync();
	};

	const apply = () => {
		const nextYear = Number(yearInput) || currentYear();
		const nextMonth = monthInput;
		setApplied({ year: nextYear, month: nextMonth });
	};

	const nextAction = (
		status: string,
	): { to: 'closed' | 'locked' | 'open'; labelKey: string; allowed: boolean } | null => {
		if (status === 'open')
			return canClose
				? { to: 'closed', labelKey: 'finance:periods.transition.closed', allowed: true }
				: null;
		if (status === 'closed')
			return canClose
				? { to: 'locked', labelKey: 'finance:periods.transition.locked', allowed: true }
				: null;
		if (status === 'locked')
			return canReopen
				? { to: 'open', labelKey: 'finance:periods.transition.open', allowed: true }
				: null;
		return null;
	};

	const columns = useMemo<ColumnDef<DataTableFeatures, TPeriod, CellData>[]>(() => {
		const base: ColumnDef<DataTableFeatures, TPeriod, CellData>[] = [
			{
				accessorKey: 'code',
				header: t('finance:common.code'),
				meta: { cellClassName: 'font-mono text-xs' },
			},
			{
				id: 'range',
				header: t('finance:periods.range'),
				cell: ({ row }) => `${formatBusinessDate(row.original.startDate, i18n.language)} → ${formatBusinessDate(row.original.endDate, i18n.language)}`,
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => (
					<Badge
						title={
							row.original.status in statusHintKey
								? t(statusHintKey[row.original.status as keyof typeof statusHintKey])
								: undefined
						}
						variant={
							row.original.status === 'open'
								? 'secondary'
								: row.original.status === 'locked'
									? 'destructive'
									: 'outline'
						}
					>
						{t(statusKey(row.original.status) as never)}
					</Badge>
				),
			},
		];
		if (!(canClose || canReopen)) return base;
		return [
			...base,
			{
				id: 'actions',
				header: t('finance:common.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => {
					const action = nextAction(row.original.status);
					return (
						<RowActions
							label={t('finance:common.actions')}
							disabled={transition.isPending}
							actions={
								action
									? [
											{
												key: action.to,
												label: t(action.labelKey as never),
												icon: action.to === 'open' ? LockOpen : Lock,
												onSelect: () =>
													action.to === 'open'
														? setReopening(row.original)
														: void confirmTransition(row.original, action.to),
											},
										]
									: []
							}
						/>
					);
				},
			},
		];
		// eslint-disable-next-line react-hooks/exhaustive-deps -- nextAction closes over canClose/canReopen
	}, [canClose, canReopen, i18n.language, t, transition, transition.isPending]);

	if (!canRead) {
		return (
			<EmptyState icon={CalendarCheck} title={t('finance:closing.title')} bordered />
		);
	}

	return (
		<div className='space-y-4'>
			<div>
				<h1 className='text-xl font-semibold'>{t('finance:closing.title')}</h1>
				<p className='text-muted-foreground text-sm'>
					{t('finance:closing.description')}
				</p>
			</div>

			{canClose ? (
				<Card>
					<CardHeader>
						<CardTitle>{t('finance:closing.checklist')}</CardTitle>
						{canCreatePeriod ? (
							<CardAction>
								<Button size='sm' onClick={() => setCreatingPeriod(true)}>
									{t('finance:periods.create')}
								</Button>
							</CardAction>
						) : null}
					</CardHeader>
					<CardContent className='space-y-3'>
						<div className='flex flex-wrap items-end gap-2'>
							<Field className='w-28'>
								<FieldLabel htmlFor='closing-year'>{t('finance:closing.year')}</FieldLabel>
								<Input
									id='closing-year'
									type='number'
									inputMode='numeric'
									min={2000}
									max={2100}
									step={1}
									value={yearInput}
									onChange={(event) => setYearInput(event.target.value)}
								/>
							</Field>
							<Field className='w-40'>
								<FieldLabel htmlFor='closing-month'>{t('finance:closing.month')}</FieldLabel>
								<MonthSelect id='closing-month' value={monthInput} onChange={setMonthInput} />
							</Field>
							<Button size='sm' variant='outline' onClick={apply}>
								{t('finance:aging.apply')}
							</Button>
							{canAmortise ? (
								<Button
									size='sm'
									variant='ghost'
									disabled={amortise.isPending}
									onClick={() => void amortise.mutateAsync()}
								>
									{t('finance:closing.runDeferredRevenue')}
								</Button>
							) : null}
							{canAmortise ? (
								<Button
									size='sm'
									variant='ghost'
									disabled={ppn.isPending}
									onClick={() => void confirmSettlePpn()}
								>
									{t('finance:closing.settlePpn')}
								</Button>
							) : null}
						</div>
						{checklist ? (
							<>
								<Badge variant={checklist.allClear ? 'secondary' : 'destructive'}>
									{checklist.allClear
										? t('finance:closing.allClear')
										: t('finance:closing.notClear')}
								</Badge>
								<div className='space-y-1'>
									{checklist.items.map((item) => (
										<div
											key={item.key}
											className='bg-muted/40 flex items-center justify-between rounded-md px-3 py-2 text-sm'
										>
											<span className='flex items-center gap-2'>
												{item.pass ? (
													<CircleCheck className='size-4 text-green-600' />
												) : (
													<CircleX className='text-destructive size-4' />
												)}
												{item.key in checklistLabelKey
													? t(checklistLabelKey[item.key as keyof typeof checklistLabelKey])
													: item.label}
											</span>
											<span className='font-mono text-xs'>{item.count}</span>
										</div>
									))}
								</div>
							</>
						) : null}
					</CardContent>
				</Card>
			) : null}

			{isError ? (
				<ErrorState error={error} bordered />
			) : !isPending && (periods?.data.length ?? 0) === 0 ? (
				<EmptyState
					icon={CalendarCheck}
					title={t('finance:periods.empty')}
					description={t('finance:periods.emptyHint')}
					action={
						canCreatePeriod ? (
							<Button size='sm' onClick={() => setCreatingPeriod(true)}>
								{t('finance:periods.create')}
							</Button>
						) : undefined
					}
					bordered
				/>
			) : (
				<div className='space-y-2'>
					<p className='text-muted-foreground text-xs'>{t('finance:periods.statusLegend')}</p>
					<DataTable
						columns={columns}
						data={periods?.data ?? []}
						loading={isPending}
						getRowId={(row) => row.id}
						bordered
					/>
				</div>
			)}
			{reopening ? (
				<PeriodReopenDialog period={reopening} onClose={() => setReopening(null)} />
			) : null}
			{creatingPeriod ? (
				<PeriodDialog
					defaultYear={applied.year}
					defaultMonth={applied.month}
					onClose={() => setCreatingPeriod(false)}
				/>
			) : null}
		</div>
	);
}
