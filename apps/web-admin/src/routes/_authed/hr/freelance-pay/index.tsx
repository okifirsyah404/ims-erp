import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Banknote, Info } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FreelanceWagePaymentDialog } from '@/components/finance/freelance-wage-payment-dialog';
import { ReasonDialog } from '@/components/finance/reason-dialog';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatIdr, todayBusinessDate } from '@/lib/format';
import {
	FREELANCE_WAGE_STATUS_VARIANT,
	freelancePayQueryOptions,
	type TFreelancePayRow,
	type TFreelanceWageBrief,
	voidFreelanceWage,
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
 */
export const Route = createFileRoute('/_authed/hr/freelance-pay/')({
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
	const queryClient = useQueryClient();
	const canPay = usePermission('payment.execute');
	const today = todayBusinessDate();
	const [from, setFrom] = useState(monthStart(today));
	const [to, setTo] = useState(today);
	const [paying, setPaying] = useState<TFreelancePayRow | null>(null);
	const [voiding, setVoiding] = useState<TFreelanceWageBrief | null>(null);
	const valid = from !== '' && to !== '' && from <= to;
	const recap = useQuery({ ...freelancePayQueryOptions(from, to), enabled: valid });

	const voidWage = useMutation({
		mutationFn: ({ id, reason }: { id: string; reason: string }) => voidFreelanceWage(id, reason),
		onSuccess: () => {
			toast.success(t('hr:freelancePay.voided'));
			void queryClient.invalidateQueries({ queryKey: ['hr', 'freelance-pay'] });
			void queryClient.invalidateQueries({ queryKey: ['payments'] });
			void queryClient.invalidateQueries({ queryKey: ['projects'] });
			setVoiding(null);
		},
		onError: (error: Error) => toast.error(error.message),
	});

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
						{row.original.days.length > 0 && (
							<div className='mt-1 text-muted-foreground text-xs'>
								{row.original.days
									.map(
										(day) =>
											`${formatBusinessDate(day.date, i18n.language)} (${day.projects.join(', ')})${day.paid ? ` ✓ ${t('hr:freelancePay.dayPaid')}` : ''}`,
									)
									.join(' · ')}
							</div>
						)}
						{row.original.wages.length > 0 && (
							<ul className='mt-2 space-y-1 text-xs'>
								{row.original.wages.map((wage) => (
									<li key={wage.id} className='flex flex-wrap items-center gap-2'>
										<Badge variant={FREELANCE_WAGE_STATUS_VARIANT[wage.status]} title={t(`hr:freelanceWage.statusHint.${wage.status}`)}>
											{t(`hr:freelanceWage.status.${wage.status}`)}
										</Badge>
										<span>
											{formatIdr(wage.amount)} ·{' '}
											{wage.rateType === 'daily'
												? t('hr:freelanceWage.dailyLine', { days: wage.validDays })
												: (wage.description ?? '')}
										</span>
										{wage.status === 'void' && wage.voidReason && (
											<span className='text-muted-foreground'>({wage.voidReason})</span>
										)}
										{canPay && wage.status === 'paid' && (
											<Button type='button' size='sm' variant='ghost' className='h-6 px-2' onClick={() => setVoiding(wage)}>
												{t('hr:freelanceWage.void')}
											</Button>
										)}
									</li>
								))}
							</ul>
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
		[t, i18n.language, canPay],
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
			<div className='flex flex-wrap items-end gap-3'>
				<DatePicker className='w-44' aria-label={t('hr:freelancePay.from')} value={from} onChange={setFrom} />
				<DatePicker className='w-44' aria-label={t('hr:freelancePay.to')} min={from} value={to} onChange={setTo} />
			</div>
			<p className='text-muted-foreground text-xs'>{t('hr:freelancePay.validDayRule')}</p>
			<DataTableCard>
				{recap.isError ? (
					<ErrorState error={recap.error} />
				) : (
					<>
						<DataTable
							columns={columns}
							data={recap.data?.rows ?? []}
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
			{voiding && (
				<ReasonDialog
					title={t('hr:freelanceWage.voidTitle')}
					description={t('hr:freelanceWage.voidHint')}
					confirmLabel={t('hr:freelanceWage.void')}
					submitting={voidWage.isPending}
					onConfirm={(reason) => voidWage.mutate({ id: voiding.id, reason })}
					onClose={() => setVoiding(null)}
				/>
			)}
		</div>
	);
}
