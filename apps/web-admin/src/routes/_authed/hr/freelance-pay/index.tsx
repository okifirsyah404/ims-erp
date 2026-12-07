import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Banknote, Eye, Info } from 'lucide-react';
import { z } from 'zod';
import { useMemo, useState } from 'react';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { ProjectFilterCombobox } from '@/components/hr/project-filter-combobox';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FreelanceWagePaymentDialog } from '@/components/finance/freelance-wage-payment-dialog';
import { formatIdr, todayBusinessDate } from '@/lib/format';
import {
	freelancePayQueryOptions,
	type TFreelancePayRow,
} from '@/lib/hr-records-api';
import { usePermission } from '@/lib/use-permission';

/**
 * `/hr/freelance-pay` — freelance pay recap (B-45, KL-4): per freelance
 * employee, the valid working days of a period (accepted site check-in and
 * that day's daily report) and, for a daily freelancer, the amount due.
 *
 * @remarks
 * M09-18: finance (`payment.execute`) pays from here — Bayar records the
 * wage, books it as a project cost and executes the payment — and voids a
 * paid wage with a reason. Days already paid are marked and never paid
 * twice; HR and the owner only read.
 *
 * U-24 (RU-19): a period summary (freelancers, total, paid, unpaid),
 * project and employee filters, a compact row (lump sum as a badge) and
 * "View details" opening the freelancer's own page with the days, jobs and
 * payment history.
 */
const searchSchema = z.object({ from: z.string().optional().catch(undefined), to: z.string().optional().catch(undefined) });

export const Route = createFileRoute('/_authed/hr/freelance-pay/')({
	validateSearch: searchSchema,
	component: FreelancePayPage,
});

/** First day of the month of a business date. */
const monthStart = (date: string) => `${date.slice(0, 8)}01`;

/** A column header with an (i) hint read on hover (RF-30). */
function hinted(label: string, hint: string) {
	return () => (
		<span className='inline-flex items-center gap-1' title={hint}>
			{label}
			<Info className='size-3 text-muted-foreground' aria-hidden />
			<span className='sr-only'>{hint}</span>
		</span>
	);
}

function FreelancePayPage() {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const canPay = usePermission('payment.execute');
	const today = todayBusinessDate();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const [from, setFrom] = useState(search.from ?? monthStart(today));
	const [to, setTo] = useState(search.to ?? today);
	const [projectId, setProjectId] = useState('');
	const [employeeId, setEmployeeId] = useState('');
	const [paying, setPaying] = useState<TFreelancePayRow | null>(null);
	const valid = from !== '' && to !== '' && from <= to;
	const recap = useQuery({ ...freelancePayQueryOptions(from, to), enabled: valid });
	const allRows = recap.data?.rows ?? [];
	/** U-24: the projects of the period's check-ins, for the filter. */
	const projectOptions = useMemo(() => {
		const seen = new Map<string, string>();
		for (const row of allRows) for (const day of row.days) day.projectIds.forEach((id, index) => seen.set(id, day.projects[index] ?? id));
		return [...seen.entries()].map(([id, code]) => ({ id, code, title: '' })).sort((a, b) => a.code.localeCompare(b.code));
	}, [allRows]);
	const rows = allRows
		.filter((row) => !employeeId || row.employeeId === employeeId)
		.filter((row) => !projectId || row.days.some((day) => day.projectIds.includes(projectId)));
	const paidTotal = allRows.reduce((sum, row) => sum + row.wages.filter((wage) => wage.status === 'paid').reduce((total, wage) => total + wage.amount, 0), 0);
	const openDetail = (id: string) => void navigate({ to: '/hr/freelance-pay/$employeeId', params: { employeeId: id }, search: { from, to } });


	/** Daily: something valid left to pay; lump sum: always payable per job. */
	const payable = (row: TFreelancePayRow) => (row.rateType === 'daily' ? row.unpaidDays > 0 && row.dailyRate !== null : row.rateType === 'lump_sum');

	const columns = useMemo<ColumnDef<DataTableFeatures, TFreelancePayRow, CellData>[]>(
		() => [
			{
				id: 'employee',
				header: t('hr:freelancePay.employee'),
				meta: { cellClassName: 'min-w-56 max-w-md whitespace-normal align-top' },
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.name}</div>
						<div className='text-muted-foreground text-xs'>
							{row.original.employeeCode}
							{row.original.employmentStatus !== 'active' && (
								<Badge variant='outline' className='ml-2'>
									{t(`hr:status.${row.original.employmentStatus as 'active' | 'inactive' | 'terminated'}`)}
								</Badge>
							)}
						</div>
						{row.original.rateType === 'lump_sum' && (
							<Badge variant='outline' className='mt-1'>
								{t('hr:freelanceRate.lump_sum')}
							</Badge>
						)}
					</>
				),
			},
			{
				id: 'rate',
				header: t('hr:freelancePay.rate'),
				meta: { cellClassName: 'align-top' },
				cell: ({ row }) =>
					row.original.rateType === 'daily' && row.original.dailyRate !== null
						? t('hr:freelanceRate.dailyAmount', { amount: formatIdr(row.original.dailyRate) })
						: row.original.rateType
							? t(`hr:freelanceRate.${row.original.rateType}`)
							: '—',
			},
			{
				accessorKey: 'checkInDays',
				header: hinted(t('hr:freelancePay.checkInDays'), t('hr:freelancePay.checkInDaysHint')),
				meta: { align: 'right', cellClassName: 'align-top' },
			},
			{
				accessorKey: 'validDays',
				header: hinted(t('hr:freelancePay.validDays'), t('hr:freelancePay.validDaysHint')),
				meta: { align: 'right', cellClassName: 'align-top' },
			},
			{
				accessorKey: 'paidDays',
				header: hinted(t('hr:freelancePay.paidDays'), t('hr:freelancePay.paidDaysHint')),
				meta: { align: 'right', cellClassName: 'align-top' },
			},
			{
				id: 'amount',
				header: t('hr:freelancePay.amount'),
				meta: { align: 'right', cellClassName: 'align-top' },
				cell: ({ row }) =>
					row.original.amount !== null ? (
						formatIdr(row.original.amount)
					) : (
						<span className='text-muted-foreground text-xs'>{t('hr:freelancePay.perJob')}</span>
					),
			},
			{
				id: 'unpaid',
				header: hinted(t('hr:freelancePay.unpaid'), t('hr:freelancePay.unpaidHint')),
				meta: { align: 'right', cellClassName: 'align-top' },
				cell: ({ row }) =>
					row.original.unpaidAmount !== null ? (
						formatIdr(row.original.unpaidAmount)
					) : (
						<span className='text-muted-foreground text-xs'>{t('hr:freelancePay.perJob')}</span>
					),
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right', cellClassName: 'align-top' },
				cell: ({ row }) => (
					<RowActions
						label={t('hr:freelanceWage.pay')}
						actions={[
							{ key: 'detail', label: t('hr:freelancePay.viewDetails'), icon: Eye, onSelect: () => openDetail(row.original.employeeId) },
							{
								key: 'pay',
								label: t('hr:freelanceWage.pay'),
								icon: Banknote,
								hidden: !(canPay && payable(row.original)),
								onSelect: () => setPaying(row.original),
							},
						]}
					/>
				),
			},
		],
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[t, i18n.language, canPay, from, to],
	);

	return (
		<div className='flex flex-col gap-6'>
			<div>
				<h1 className='font-semibold text-2xl tracking-tight'>{t('hr:freelancePay.title')}</h1>
				<p className='text-muted-foreground text-sm'>{t('hr:freelancePay.description')}</p>
			</div>
			<div className='rounded-md border bg-muted/40 p-3 text-sm'>
				<p className='font-medium'>{t('hr:freelancePay.howTo.title')}</p>
				<ol className='mt-1 list-decimal space-y-0.5 pl-5 text-muted-foreground'>
					<li>{t('hr:freelancePay.howTo.step1')}</li>
					<li>{t('hr:freelancePay.howTo.step2')}</li>
					<li>{t('hr:freelancePay.howTo.step3')}</li>
					<li>{t('hr:freelancePay.howTo.step4')}</li>
				</ol>
			</div>
			{recap.data && allRows.length > 0 && (
				<div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
					{[
						[String(allRows.length), t('hr:freelancePay.summary.count')],
						[formatIdr(recap.data.totalAmount), t('hr:freelancePay.summary.total')],
						[formatIdr(paidTotal), t('hr:freelancePay.summary.paid')],
						[formatIdr(recap.data.totalUnpaid), t('hr:freelancePay.summary.unpaid')],
					].map(([value, label]) => (
						<div key={label} className='rounded-lg border p-4'>
							<div className='text-xl font-semibold tabular-nums'>{value}</div>
							<div className='text-sm text-muted-foreground'>{label}</div>
						</div>
					))}
				</div>
			)}
			<div className='flex flex-wrap items-end gap-3'>
				<DatePicker className='w-44' aria-label={t('hr:freelancePay.from')} value={from} onChange={setFrom} />
				<DatePicker className='w-44' aria-label={t('hr:freelancePay.to')} min={from} value={to} onChange={setTo} />
				<ProjectFilterCombobox className='w-56' projects={projectOptions} value={projectId} allLabel={t('hr:siteVisits.allProjects')} onChange={setProjectId} />
				<EmployeeCombobox className='w-64' value={employeeId} allowAll={t('hr:field.employee')} onChange={setEmployeeId} />
			</div>
			<p className='text-muted-foreground text-xs'>{t('hr:freelancePay.validDayRule')}</p>
			<DataTableCard>
				{recap.isError ? (
					<ErrorState error={recap.error} />
				) : (
					<>
						<DataTable
							columns={columns}
							data={rows}
							getRowId={(row) => row.employeeId}
							loading={recap.isPending && valid}
							empty={<EmptyState title={t('hr:freelancePay.empty')} description={t('hr:freelancePay.emptyHint')} size='sm' />}
						/>
						{recap.data && recap.data.rows.length > 0 ? (
							<div className='flex flex-wrap justify-end gap-6 border-t pt-3 text-sm'>
								<span>
									{t('hr:freelancePay.amount')}: <span className='font-medium tabular-nums'>{formatIdr(recap.data.totalAmount)}</span>
								</span>
								<span>
									{t('hr:freelancePay.unpaid')}: <span className='font-medium tabular-nums'>{formatIdr(recap.data.totalUnpaid)}</span>
								</span>
							</div>
						) : null}
					</>
				)}
			</DataTableCard>
			{!canPay && <p className='text-muted-foreground text-xs'>{t('hr:freelancePay.payByFinance')}</p>}
			{paying && <FreelanceWagePaymentDialog row={paying} from={from} to={to} onClose={() => setPaying(null)} />}
		</div>
	);
}
