import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import {
	Card,
	CardAction,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { PageSkeleton } from '@/components/page-skeleton';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { assetsQueryOptions } from '@/lib/asset-api';
import {
	capitalizeAsset,
	FISCAL_GROUPS,
	fiscalReportQueryOptions,
	fixedAssetsQueryOptions,
	runDepreciation,
	setFiscalGroup,
	type TDepreciationRunResult,
	type TFiscalGroup,
	type TFiscalReportRow,
	type TFixedAsset,
} from '@/lib/finance-api';
import { formatAmount } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';
import { AccountCombobox } from './account-combobox';
import { POSTABLE_ACCOUNT_FILTER } from './account-picker';

const money = (minor: number | null) => (minor === null ? '—' : formatAmount(minor));
const NONE = 'none';

/**
 * `/finance/fixed-assets` (ERP-0145): capitalized inventory items with their
 * book, the monthly depreciation run, and the fiscal (UU PPh Pasal 11)
 * report. The physical asset register stays in inventory. The run is the
 * one depreciation path (M06-14): it capitalizes register items without a
 * book, posts the journal, and lists every asset it left out.
 */
export function FixedAssetsPage() {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const canPost = usePermission('journal.post');
	const books = useQuery(fixedAssetsQueryOptions());
	const [now] = useState(() => new Date());
	const [year, setYear] = useState(String(now.getFullYear()));
	const [month, setMonth] = useState(String(now.getMonth() + 1));
	const [reportYear, setReportYear] = useState(String(now.getFullYear()));
	const report = useQuery(fiscalReportQueryOptions(Number(reportYear) || now.getFullYear()));
	const [capitalizing, setCapitalizing] = useState(false);
	const [lastRun, setLastRun] = useState<{ period: string; result: TDepreciationRunResult } | null>(null);
	const refresh = () => queryClient.invalidateQueries({ queryKey: ['finance', 'fixed-assets'] });

	const run = useMutation({
		mutationFn: () => runDepreciation(Number(year), Number(month)),
		onSuccess: (result) => {
			toast.success(t('finance:fixedAssets.runDone', { count: result.depreciated, total: money(result.total) }));
			setLastRun({ period: `${year}-${month.padStart(2, '0')}`, result });
			void refresh();
			// The run may capitalize register items and moves their book value.
			void queryClient.invalidateQueries({ queryKey: ['assets'] });
			void queryClient.invalidateQueries({ queryKey: ['asset-depreciations'] });
		},
		onError: (error: Error) => toast.error(error.message),
	});
	const group = useMutation({
		mutationFn: (input: { itemId: string; fiscalGroup: TFiscalGroup | null }) => setFiscalGroup(input.itemId, input.fiscalGroup),
		onSuccess: () => void refresh(),
		onError: (error: Error) => toast.error(error.message),
	});

	const bookColumns = useMemo<ColumnDef<DataTableFeatures, TFixedAsset, CellData>[]>(
		() => [
			{ accessorKey: 'itemCode', header: t('finance:common.code'), meta: { cellClassName: 'font-mono text-xs' } },
			{ accessorKey: 'itemName', header: t('finance:fixedAssets.item') },
			{ accessorKey: 'capitalizedOn', header: t('finance:fixedAssets.capitalizedOn') },
			{
				id: 'capitalizedAmount',
				header: t('finance:fixedAssets.cost'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.capitalizedAmount),
			},
			{
				id: 'accumulated',
				header: t('finance:fixedAssets.accumulated'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.accumulatedDepreciation),
			},
			{
				id: 'bookValue',
				header: t('finance:fixedAssets.bookValue'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.bookValue),
			},
			{
				id: 'fiscalGroup',
				header: t('finance:fixedAssets.fiscalGroup'),
				cell: ({ row }) => (
					<Select
						value={row.original.fiscalGroup ?? NONE}
						disabled={!canPost || row.original.status !== 'active'}
						onValueChange={(value: string | null) =>
							group.mutate({ itemId: row.original.itemId ?? '', fiscalGroup: !value || value === NONE ? null : (value as TFiscalGroup) })
						}
					>
						<SelectTrigger className='w-48 text-xs'>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={NONE}>{t('finance:fixedAssets.noGroup')}</SelectItem>
							{FISCAL_GROUPS.map((value) => (
								<SelectItem key={value} value={value}>
									{t(`finance:fixedAssets.group.${value}`)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				),
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => <Badge variant='outline'>{t(`finance:fixedAssets.status.${row.original.status}`)}</Badge>,
			},
		],
		[canPost, group, t],
	);

	const fiscalColumns = useMemo<ColumnDef<DataTableFeatures, TFiscalReportRow, CellData>[]>(
		() => [
			{
				id: 'item',
				header: t('finance:fixedAssets.item'),
				cell: ({ row }) => (
					<>
						<span className='font-mono text-xs'>{row.original.itemCode}</span> {row.original.itemName}
					</>
				),
			},
			{
				id: 'fiscalGroup',
				header: t('finance:fixedAssets.fiscalGroup'),
				cell: ({ row }) =>
					row.original.fiscalGroup ? t(`finance:fixedAssets.group.${row.original.fiscalGroup}`) : t('finance:fixedAssets.noGroup'),
			},
			{
				id: 'fiscal',
				header: t('finance:fixedAssets.fiscalYear'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.fiscalDepreciation),
			},
			{
				id: 'commercial',
				header: t('finance:fixedAssets.commercialYear'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.commercialDepreciation),
			},
			{
				id: 'difference',
				header: t('finance:fixedAssets.difference'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.difference),
			},
		],
		[t],
	);

	if (books.isPending) return <PageSkeleton cards={2} />;
	if (books.isError) return <ErrorState error={books.error} bordered />;
	return (
		<div className='flex flex-col gap-6 p-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('finance:fixedAssets.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('finance:fixedAssets.description')}</p>
				</div>
				{canPost ? (
					<div className='flex max-w-xl flex-col items-end gap-1'>
						<div className='flex flex-wrap items-center gap-2'>
							<Input className='w-20' aria-label={t('finance:fixedAssets.year')} value={year} onChange={(event) => setYear(event.target.value)} />
							<Input className='w-14' aria-label={t('finance:fixedAssets.month')} value={month} onChange={(event) => setMonth(event.target.value)} />
							<Button variant='outline' disabled={run.isPending} onClick={() => run.mutate()}>
								{t('finance:fixedAssets.run')}
							</Button>
							<Button onClick={() => setCapitalizing(true)}>
								<Plus data-icon='inline-start' />
								{t('finance:fixedAssets.capitalize')}
							</Button>
						</div>
						{/* RF-31: the run's rules, shown before it is used. */}
						<p className='text-right text-xs text-muted-foreground'>{t('finance:fixedAssets.runHint')}</p>
					</div>
				) : null}
			</div>

			{lastRun ? <RunResultCard period={lastRun.period} result={lastRun.result} /> : null}

			<Card>
				<CardHeader>
					<CardTitle>{t('finance:fixedAssets.title')}</CardTitle>
					{canPost ? (
						<CardAction>
							<Button size='sm' onClick={() => setCapitalizing(true)}>
								<Plus data-icon='inline-start' />
								{t('finance:fixedAssets.capitalize')}
							</Button>
						</CardAction>
					) : null}
				</CardHeader>
				<CardContent>
					{books.data.length === 0 ? (
						<EmptyState size='sm' title={t('finance:fixedAssets.empty')} />
					) : (
						<DataTable columns={bookColumns} data={books.data} getRowId={(row) => row.id} />
					)}
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('finance:fixedAssets.fiscalTitle')}</CardTitle>
					<CardDescription>{t('finance:fixedAssets.fiscalHint')}</CardDescription>
					<CardAction>
						<Input className='w-24' aria-label={t('finance:fixedAssets.year')} value={reportYear} onChange={(event) => setReportYear(event.target.value)} />
					</CardAction>
				</CardHeader>
				<CardContent>
					{(report.data?.rows ?? []).length === 0 ? (
						<EmptyState size='sm' title={t('finance:fixedAssets.fiscalEmpty')} />
					) : (
						<DataTable columns={fiscalColumns} data={report.data?.rows ?? []} getRowId={(row) => row.itemId} loading={report.isPending} />
					)}
				</CardContent>
			</Card>

			{capitalizing ? <CapitalizeDialog onClose={() => setCapitalizing(false)} onSaved={refresh} /> : null}
		</div>
	);
}

/**
 * Outcome of the last run (M06-14): what was depreciated, capitalized and
 * adopted, and every asset left out with its reason, so none is skipped
 * silently.
 */
function RunResultCard({ period, result }: { period: string; result: TDepreciationRunResult }) {
	const { t } = useTranslation(['finance', 'common']);
	const posted = result.journalEntryId !== null;
	const skippedColumns: ColumnDef<DataTableFeatures, TDepreciationRunResult['skipped'][number], CellData>[] = [
		{ accessorKey: 'itemCode', header: t('finance:common.code'), meta: { cellClassName: 'font-mono text-xs' } },
		{ accessorKey: 'itemName', header: t('finance:fixedAssets.item') },
		{
			id: 'reason',
			header: t('finance:fixedAssets.reason'),
			cell: ({ row }) => t(`finance:fixedAssets.skip.${row.original.reason}`),
		},
	];
	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('finance:fixedAssets.runResultTitle', { period })}</CardTitle>
				<CardDescription>
					{posted
						? t('finance:fixedAssets.runSummary', {
								depreciated: result.depreciated,
								capitalized: result.capitalized,
								adopted: result.adopted,
								total: money(result.total),
							})
						: t('finance:fixedAssets.runNothing')}
				</CardDescription>
			</CardHeader>
			{result.skipped.length > 0 ? (
				<CardContent className='flex flex-col gap-2'>
					<p className='text-sm font-medium'>{t('finance:fixedAssets.skippedTitle', { count: result.skipped.length })}</p>
					<p className='text-xs text-muted-foreground'>{t('finance:fixedAssets.skippedHint')}</p>
					<DataTable columns={skippedColumns} data={result.skipped} getRowId={(row) => row.itemId} />
				</CardContent>
			) : null}
		</Card>
	);
}

function CapitalizeDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const items = useQuery(assetsQueryOptions({ page: 1, limit: 100 }));
	const [itemId, setItemId] = useState(NONE);
	const [accountId, setAccountId] = useState(NONE);
	const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [fiscalGroup, setGroup] = useState<string>(NONE);
	const save = useMutation({
		mutationFn: () =>
			capitalizeAsset(itemId, {
				capitalizedOn: date,
				counterpartAccountId: accountId,
				fiscalGroup: fiscalGroup === NONE ? null : (fiscalGroup as TFiscalGroup),
			}),
		onSuccess: () => {
			toast.success(t('finance:fixedAssets.capitalized'));
			onSaved();
			onClose();
		},
		onError: (error: Error) => toast.error(error.message),
	});
	const valid = itemId !== NONE && accountId !== NONE;
	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (valid) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:fixedAssets.capitalize')}</DialogTitle>
						<DialogDescription>{t('finance:fixedAssets.capitalizeHint')}</DialogDescription>
					</DialogHeader>
					<Field>
						<FieldLabel htmlFor='cap-item'>{t('finance:fixedAssets.item')}</FieldLabel>
						<Select value={itemId} onValueChange={(value: string | null) => setItemId(value ?? NONE)}>
							<SelectTrigger id='cap-item'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={NONE}>{t('finance:common.none')}</SelectItem>
								{(items.data?.data ?? [])
									.filter((item) => item.acquisitionCost > 0)
									.map((item) => (
										<SelectItem key={item.id} value={item.id}>
											{item.code} — {item.name} (Rp {money(item.acquisitionCost)})
										</SelectItem>
									))}
							</SelectContent>
						</Select>
					</Field>
					<Field>
						<FieldLabel htmlFor='cap-account'>{t('finance:fixedAssets.counterpart')}</FieldLabel>
						<AccountCombobox
							id='cap-account'
							value={accountId === NONE ? null : accountId}
							filter={POSTABLE_ACCOUNT_FILTER}
							onChange={(account) => setAccountId(account?.id ?? NONE)}
						/>
						<FieldDescription>{t('finance:accountPicker.hintPostable')}</FieldDescription>
					</Field>
					<div className='grid gap-3 sm:grid-cols-2'>
						<Field>
							<FieldLabel htmlFor='cap-date'>{t('finance:fixedAssets.capitalizedOn')}</FieldLabel>
							<DatePicker value={date} onChange={setDate} />
						</Field>
						<Field>
							<FieldLabel htmlFor='cap-group'>{t('finance:fixedAssets.fiscalGroup')}</FieldLabel>
							<Select value={fiscalGroup} onValueChange={(value: string | null) => setGroup(value ?? NONE)}>
								<SelectTrigger id='cap-group'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={NONE}>{t('finance:fixedAssets.noGroup')}</SelectItem>
									{FISCAL_GROUPS.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`finance:fixedAssets.group.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
					</div>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={!valid || save.isPending}>
							{t('finance:fixedAssets.capitalize')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
