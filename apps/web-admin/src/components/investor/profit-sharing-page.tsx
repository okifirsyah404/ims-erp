import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Calculator, Lock, LockOpen, PieChart, Settings2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { SectionSkeleton } from '@/components/page-skeleton';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatIdr } from '@/lib/format';
import {
	availablePeriodsQueryOptions,
	calculatePeriod,
	INVESTOR_KEY,
	periodsQueryOptions,
	type TAvailablePeriod,
	type TProfitSharingPeriod,
} from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

import { InvestorPageHeader, StatusBadge, useActionError, useInvestorLabels } from './investor-shared';

const PAGE_SIZE = 20;

/**
 * Profit sharing (`/finance/investors/profit-sharing`): the periods with
 * their status, and "Calculate period" for the next period whose months are
 * all locked (decision 7).
 */
export function ProfitSharingPage() {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const navigate = useNavigate();
	const canRead = usePermission('profit_distribution.read');
	const canCalculate = usePermission('profit_distribution.calculate');
	const [page, setPage] = useState(1);
	const [calculating, setCalculating] = useState(false);
	const { data, isPending, isError, error } = useQuery({
		...periodsQueryOptions({ page, limit: PAGE_SIZE }),
		placeholderData: (previous) => previous,
		enabled: canRead,
	});

	const columns = useMemo<ColumnDef<DataTableFeatures, TProfitSharingPeriod, CellData>[]>(
		() => [
			{
				accessorKey: 'code',
				header: t('finance:common.code'),
				meta: { cellClassName: 'font-mono text-xs' },
				cell: ({ row }) => (
					<Link to='/finance/investors/profit-sharing/$periodId' params={{ periodId: row.original.id }} className='hover:underline'>
						{row.original.code}
					</Link>
				),
			},
			{
				id: 'period',
				header: t('finance:investor.periods.period'),
				cell: ({ row }) =>
					`${formatBusinessDate(row.original.periodStart, i18n.language)} – ${formatBusinessDate(row.original.periodEnd, i18n.language)}`,
			},
			{ id: 'frequency', header: t('finance:investor.settings.frequency'), cell: ({ row }) => labels.frequency(row.original.frequency) },
			{
				id: 'profit',
				header: t('finance:investor.period.profitAfterTax'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.profitAfterTax),
			},
			{
				id: 'pool',
				header: t('finance:investor.period.pool'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.investorPoolAmount),
			},
			{
				id: 'payable',
				header: t('finance:investor.period.payable'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.payableAmount),
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => (
					<span className='inline-flex flex-wrap gap-1'>
						<StatusBadge
							value={row.original.status}
							label={labels.periodStatus(row.original.status)}
							hint={row.original.cancelReason ?? labels.periodStatusHint(row.original.status)}
						/>
						{row.original.publishedAt ? <StatusBadge value='published' label={t('finance:investor.period.published')} /> : null}
					</span>
				),
			},
		],
		[i18n.language, labels, t],
	);

	if (!canRead) return <EmptyState icon={PieChart} title={t('finance:investor.periods.title')} bordered />;
	const rows = data?.rows ?? [];

	return (
		<div className='space-y-4'>
			<InvestorPageHeader
				title={t('finance:investor.periods.title')}
				description={t('finance:investor.periods.description')}
				actions={
					<>
						<Button size='sm' variant='outline' render={<Link to='/finance/investors/profit-sharing/settings' />}>
							<Settings2 className='size-4' data-icon='inline-start' />
							{t('finance:investor.settings.title')}
						</Button>
						{canCalculate ? (
							<Button size='sm' onClick={() => setCalculating(true)}>
								<Calculator className='size-4' data-icon='inline-start' />
								{t('finance:investor.periods.calculate')}
							</Button>
						) : null}
					</>
				}
			/>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && rows.length === 0 ? (
					<EmptyState icon={PieChart} title={t('finance:investor.periods.empty')} description={t('finance:investor.periods.emptyHint')} />
				) : (
					<DataTable columns={columns} data={rows} loading={isPending} getRowId={(row) => row.id} />
				)}
				<PaginationControls page={page} totalPages={data?.pagination.totalPages ?? 1} onPageChange={setPage} />
			</DataTableCard>
			{calculating ? (
				<CalculateDialog
					onClose={() => setCalculating(false)}
					onDone={(id) => {
						setCalculating(false);
						void navigate({ to: '/finance/investors/profit-sharing/$periodId', params: { periodId: id } });
					}}
				/>
			) : null}
		</div>
	);
}

/** Month `YYYY-MM` as "Jan 2026" in the UI language. */
function monthLabel(month: string, language: string): string {
	return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'id-ID', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
		new Date(`${month}-01T00:00:00Z`),
	);
}

/** Pick an available period and calculate its draft (every month must be locked). */
function CalculateDialog({ onClose, onDone }: { onClose: () => void; onDone: (periodId: string) => void }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const query = useQuery(availablePeriodsQueryOptions());
	const [message, setMessage] = useState<string | null>(null);
	const calculate = useMutation({
		mutationFn: (period: TAvailablePeriod) => calculatePeriod(period.periodStart),
		onSuccess: (period) => {
			toast.success(t('finance:investor.periods.calculated', { code: period.code }));
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
			onDone(period.id);
		},
		onError: (cause) => setMessage(actionError(cause)),
	});

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<DialogHeader>
					<DialogTitle>{t('finance:investor.periods.calculate')}</DialogTitle>
					<DialogDescription>{t('finance:investor.periods.calculateDescription')}</DialogDescription>
				</DialogHeader>
				<FormErrorSummary items={[]} formMessage={message} />
				{query.isPending ? (
					<SectionSkeleton />
				) : query.isError ? (
					<ErrorState error={query.error} size='sm' />
				) : query.data.length === 0 ? (
					<EmptyState size='sm' title={t('finance:investor.periods.noneAvailable')} />
				) : (
					<ul className='flex flex-col gap-3'>
						{query.data.map((period) => (
							<li key={period.periodStart} className='flex flex-col gap-2 rounded-md border p-3'>
								<div className='flex items-center justify-between gap-2'>
									<span className='text-sm font-medium'>
										{formatBusinessDate(period.periodStart, i18n.language)} – {formatBusinessDate(period.periodEnd, i18n.language)}
										<span className='block text-muted-foreground text-xs'>{labels.frequency(period.frequency)}</span>
									</span>
									<Button size='sm' disabled={!period.computable || calculate.isPending} onClick={() => calculate.mutate(period)}>
										{calculate.isPending ? t('finance:investor.periods.calculating') : t('finance:investor.periods.calculateButton')}
									</Button>
								</div>
								<ul className='flex flex-wrap gap-2'>
									{period.months.map((month) => (
										<li
											key={month.month}
											className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${month.locked ? '' : 'border-destructive text-destructive'}`}
											title={month.locked ? t('finance:investor.periods.locked') : t('finance:investor.periods.notLocked')}
										>
											{month.locked ? <Lock className='size-3' /> : <LockOpen className='size-3' />}
											{monthLabel(month.month, i18n.language)}
										</li>
									))}
								</ul>
								{period.computable ? null : (
									<p className='text-muted-foreground text-xs'>
										{period.months.every((month) => month.locked) ? t('finance:investor.periods.inOrder') : t('finance:investor.periods.lockFirst')}
									</p>
								)}
							</li>
						))}
					</ul>
				)}
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
				</DialogFooter>
			</ScrollDialogContent>
		</Dialog>
	);
}
