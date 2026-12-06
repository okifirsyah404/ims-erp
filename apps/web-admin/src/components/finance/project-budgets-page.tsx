import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState } from '@/components/empty-state';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { MoneyInput } from '@/components/money-input';
import { SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import {
	activateBudget,
	budgetReportQueryOptions,
	budgetVersionsQueryOptions,
	createBudgetVersion,
	replaceBudgetLines,
	setBudgetMode,
	type TBudgetLine,
	type TBudgetReport,
	toMinor,
} from '@/lib/finance-api';
import { formatAmount, minorToRupiah } from '@/lib/format';
import { focusControl } from '@/lib/form-validation';
import { usePermission } from '@/lib/use-permission';
import { AccountCombobox } from './account-combobox';
import { accountLabel, EXPENSE_ACCOUNT_FILTER, useAccountLabels } from './account-picker';
import { ProjectSelect } from './project-select';

const money = (minor: number) => formatAmount(minor);

/**
 * `/finance/project-budgets` (ERP-0146): versioned budget per project x
 * account x month, the draft editor, activation and the budget vs actual
 * report with the purchase-order commitment.
 */
export function ProjectBudgetsPage() {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const canManage = usePermission('journal.approve');
	const [projectId, setProjectId] = useState<string | null>(null);
	const versions = useQuery({ ...budgetVersionsQueryOptions(projectId ?? ''), enabled: projectId !== null });
	const report = useQuery({ ...budgetReportQueryOptions(projectId ?? ''), enabled: projectId !== null });
	const reportAccountIds = useMemo(() => (report.data?.rows ?? []).map((row) => row.accountId), [report.data]);
	const accountName = useAccountLabels(reportAccountIds);
	const draft = versions.data?.find((version) => version.status === 'draft') ?? null;
	const [lines, setLines] = useState<Array<TBudgetLine & { key: string }> | null>(null);
	// U-7f (P7-6): lines without an account are named on Save, not by disabling it.
	const [missingAccount, setMissingAccount] = useState<ReadonlySet<string>>(new Set());
	const editing = lines ?? (draft ? draft.lines.map((line) => ({ ...line, key: line.id })) : []);
	const refresh = () => queryClient.invalidateQueries({ queryKey: ['finance', 'budgets'] });
	const onError = (error: Error) => toast.error(error.message);

	const create = useMutation({ mutationFn: () => createBudgetVersion(projectId!), onSuccess: () => { setLines(null); void refresh(); }, onError });
	const save = useMutation({
		mutationFn: () => replaceBudgetLines(draft!.id, editing.map(({ accountId, period, amount }) => ({ accountId, period, amount }))),
		onSuccess: () => {
			toast.success(t('finance:budgets.saved'));
			setLines(null);
			void refresh();
		},
	});
	const saveLines = () => {
		save.reset();
		const missing = editing.filter((line) => !line.accountId).map((line) => line.key);
		setMissingAccount(new Set(missing));
		if (missing[0]) return focusControl(`budget-line-${missing[0]}-account`);
		save.mutate();
	};
	const activate = useMutation({ mutationFn: () => activateBudget(draft!.id), onSuccess: () => { toast.success(t('finance:budgets.activated')); void refresh(); }, onError });
	const mode = useMutation({ mutationFn: (input: { id: string; mode: 'warn' | 'block' }) => setBudgetMode(input.id, input.mode), onSuccess: () => void refresh(), onError });
	const active = versions.data?.find((version) => version.status === 'active') ?? null;
	const update = (key: string, patch: Partial<TBudgetLine>) => setLines(editing.map((line) => (line.key === key ? { ...line, ...patch } : line)));

	const reportColumns = useMemo<ColumnDef<DataTableFeatures, TBudgetReport['rows'][number], CellData>[]>(
		() => [
			{ accessorKey: 'period', header: t('finance:budgets.period') },
			{
				id: 'account',
				header: t('finance:settlements.account'),
				cell: ({ row }) => {
					const account = accountName.get(row.original.accountId);
					return account ? accountLabel(account) : row.original.accountId;
				},
			},
			{
				id: 'budget',
				header: t('finance:budgets.total.budget'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.budget),
			},
			{
				id: 'actual',
				header: t('finance:budgets.total.actual'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.actual),
			},
			{
				id: 'variance',
				header: t('finance:budgets.variance'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => {
					const variance = row.original.budget - row.original.actual;
					return <span className={variance < 0 ? 'text-destructive' : undefined}>{money(variance)}</span>;
				},
			},
		],
		[accountName, t],
	);

	return (
		<div className='flex flex-col gap-6 p-6'>
			<div>
				<h1 className='text-2xl font-bold'>{t('finance:budgets.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('finance:budgets.description')}</p>
			</div>
			<div className='w-96 max-w-full'>
				<ProjectSelect value={projectId} onChange={(next) => { setProjectId(next); setLines(null); }} />
			</div>
			{projectId && versions.data ? (
				<>
					<div className='flex flex-wrap items-center gap-2'>
						{versions.data.map((version) => (
							<Badge key={version.id} variant={version.status === 'active' ? 'default' : 'outline'}>
								v{version.version} · {t(`finance:budgets.status.${version.status}`)}
							</Badge>
						))}
						{canManage && !draft ? (
							<Button size='sm' variant='outline' disabled={create.isPending} onClick={() => create.mutate()}>
								<Plus className='size-4' data-icon='inline-start' />
								{t('finance:budgets.newVersion')}
							</Button>
						) : null}
						{active && canManage ? (
							<Select value={active.controlMode} onValueChange={(value: string | null) => value && mode.mutate({ id: active.id, mode: value as 'warn' | 'block' })}>
								<SelectTrigger className='w-56'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='warn'>{t('finance:budgets.mode.warn')}</SelectItem>
									<SelectItem value='block'>{t('finance:budgets.mode.block')}</SelectItem>
								</SelectContent>
							</Select>
						) : null}
					</div>

					{draft && canManage ? (
						<Card>
							<CardHeader>
								<CardTitle>{t('finance:budgets.draftTitle', { version: draft.version })}</CardTitle>
							</CardHeader>
							<CardContent className='space-y-2'>
							<FormErrorSummary items={[]} formMessage={save.error?.message ?? null} />
							<p className='text-muted-foreground text-xs'>{t('finance:accountPicker.hintExpense')}</p>
							{editing.length > 0 ? (
								<div className='hidden gap-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[1fr_9rem_10rem_2.5rem]' aria-hidden>
									<span>{t('finance:settlements.account')}</span>
									<span>{t('finance:budgets.period')}</span>
									<span>{t('finance:common.amount')}</span>
									<span />
								</div>
							) : null}
							{editing.map((line) => (
								<div key={line.key} className='space-y-1'>
								<div className='grid items-center gap-2 sm:grid-cols-[1fr_9rem_10rem_auto]'>
									<AccountCombobox
										id={`budget-line-${line.key}-account`}
										value={line.accountId || null}
										filter={EXPENSE_ACCOUNT_FILTER}
										placeholder={t('finance:settlements.account')}
										ariaLabel={t('finance:settlements.account')}
										onChange={(account) => update(line.key, { accountId: account?.id ?? '' })}
									/>
									<Input type='month' aria-label={t('finance:budgets.period')} value={line.period} onChange={(event) => update(line.key, { period: event.target.value })} />
									<MoneyInput aria-label={t('finance:common.amount')} value={minorToRupiah(line.amount)} onValueChange={(value) => update(line.key, { amount: toMinor(value) })} />
									<Button type='button' size='icon' variant='ghost' aria-label={t('finance:settlements.removeLine')} onClick={() => setLines(editing.filter((item) => item.key !== line.key))}>
										<Trash2 className='size-4' />
									</Button>
								</div>
								{missingAccount.has(line.key) && !line.accountId ? (
									<p className='text-destructive text-sm' role='alert'>
										{t('common:formError.required', { label: t('finance:settlements.account') })}
									</p>
								) : null}
								</div>
							))}
							<div className='flex flex-wrap gap-2'>
								<Button
									size='sm'
									variant='outline'
									onClick={() => setLines([...editing, { key: String(Date.now()), accountId: '', period: new Date().toISOString().slice(0, 7), amount: 0 }])}
								>
									<Plus className='size-4' data-icon='inline-start' />
									{t('finance:settlements.addLine')}
								</Button>
								<Button size='sm' disabled={save.isPending} onClick={saveLines}>
									{t('common:action.save')}
								</Button>
								<Button size='sm' variant='secondary' disabled={activate.isPending || lines !== null} onClick={() => activate.mutate()}>
									{t('finance:budgets.activate')}
								</Button>
							</div>
							</CardContent>
						</Card>
					) : null}

					{projectId && report.isPending ? (
						<SectionSkeleton lines={5} />
					) : report.data ? (
						<div className='space-y-3'>
							<div className='grid gap-3 sm:grid-cols-4'>
								{(['budget', 'actual', 'commitment', 'available'] as const).map((key) => (
									<Card key={key} size='sm' className='gap-0 py-3'>
										<CardContent>
										<p className='text-muted-foreground text-xs'>{t(`finance:budgets.total.${key}`)}</p>
										<p className={`text-lg font-semibold tabular-nums ${key === 'available' && report.data.totals.available < 0 ? 'text-destructive' : ''}`}>
											Rp {money(report.data.totals[key])}
										</p>
										</CardContent>
									</Card>
								))}
							</div>
							{report.data.rows.length === 0 ? (
								<EmptyState size='sm' title={t('finance:budgets.emptyReport')} />
							) : (
								<DataTable
									columns={reportColumns}
									data={report.data.rows}
									getRowId={(row) => `${row.accountId}-${row.period}`}
								/>
							)}
						</div>
					) : null}
				</>
			) : null}
		</div>
	);
}
