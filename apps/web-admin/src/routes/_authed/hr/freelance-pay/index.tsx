import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@ims-erp/ui/components/table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { formatBusinessDate, formatIdr, todayBusinessDate } from '@/lib/format';
import { freelancePayQueryOptions } from '@/lib/hr-records-api';

/**
 * `/hr/freelance-pay` — freelance pay recap (B-45, KL-4): per freelance
 * employee, the valid working days of a period (accepted site check-ins;
 * the daily report joins the rule with B-44) and, for a daily freelancer,
 * the amount due. Paying is finance's (M09-18).
 */
export const Route = createFileRoute('/_authed/hr/freelance-pay/')({
	component: FreelancePayPage,
});

/** First day of the month of a business date. */
const monthStart = (date: string) => `${date.slice(0, 8)}01`;

function FreelancePayPage() {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const today = todayBusinessDate();
	const [from, setFrom] = useState(monthStart(today));
	const [to, setTo] = useState(today);
	const valid = from !== '' && to !== '' && from <= to;
	const recap = useQuery({ ...freelancePayQueryOptions(from, to), enabled: valid });

	return (
		<div className='flex flex-col gap-6'>
			<div>
				<h1 className='font-semibold text-2xl tracking-tight'>{t('hr:freelancePay.title')}</h1>
				<p className='text-muted-foreground text-sm'>{t('hr:freelancePay.description')}</p>
			</div>
			<div className='flex flex-wrap items-end gap-3'>
				<DatePicker className='w-44' aria-label={t('hr:freelancePay.from')} value={from} onChange={setFrom} />
				<DatePicker className='w-44' aria-label={t('hr:freelancePay.to')} min={from} value={to} onChange={setTo} />
			</div>
			<p className='text-muted-foreground text-xs'>{t('hr:freelancePay.validDayRule')}</p>
			<DataTableCard>
				{recap.isPending && valid ? (
					<SectionSkeleton />
				) : recap.isError ? (
					<ErrorState error={recap.error} />
				) : !recap.data || recap.data.rows.length === 0 ? (
					<EmptyState title={t('hr:freelancePay.empty')} description={t('hr:freelancePay.emptyHint')} size='sm' />
				) : (
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>{t('hr:freelancePay.employee')}</TableHead>
								<TableHead>{t('hr:freelancePay.rate')}</TableHead>
								<TableHead className='text-right' title={t('hr:freelancePay.checkInDaysHint')}>
									{t('hr:freelancePay.checkInDays')}
								</TableHead>
								<TableHead className='text-right' title={t('hr:freelancePay.validDaysHint')}>
									{t('hr:freelancePay.validDays')}
								</TableHead>
								<TableHead className='text-right'>{t('hr:freelancePay.amount')}</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{recap.data.rows.map((row) => (
								<TableRow key={row.employeeId}>
									<TableCell className='min-w-56 max-w-md whitespace-normal'>
										<div className='font-medium'>{row.name}</div>
										<div className='text-muted-foreground text-xs'>
											{row.employeeCode}
											{row.employmentStatus !== 'active' && (
												<Badge variant='outline' className='ml-2'>
													{t(`hr:status.${row.employmentStatus as 'active' | 'inactive' | 'terminated'}`)}
												</Badge>
											)}
										</div>
										{row.days.length > 0 && (
											<div className='mt-1 text-muted-foreground text-xs'>
												{row.days
													.map((day) => `${formatBusinessDate(day.date, i18n.language)} (${day.projects.join(', ')})`)
													.join(' · ')}
											</div>
										)}
									</TableCell>
									<TableCell>
										{row.rateType === 'daily' && row.dailyRate !== null
											? t('hr:freelanceRate.dailyAmount', { amount: formatIdr(row.dailyRate) })
											: row.rateType
												? t(`hr:freelanceRate.${row.rateType}`)
												: '—'}
									</TableCell>
									<TableCell className='text-right'>{row.checkInDays}</TableCell>
									<TableCell className='text-right'>{row.validDays}</TableCell>
									<TableCell className='text-right'>
										{row.amount !== null ? formatIdr(row.amount) : <span className='text-muted-foreground text-xs'>{t('hr:freelancePay.perJob')}</span>}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
						<TableFooter>
							<TableRow>
								<TableCell colSpan={4}>{t('hr:freelancePay.total')}</TableCell>
								<TableCell className='text-right'>{formatIdr(recap.data.totalAmount)}</TableCell>
							</TableRow>
						</TableFooter>
					</Table>
				)}
			</DataTableCard>
		</div>
	);
}
