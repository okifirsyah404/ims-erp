import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { formatBusinessDate, formatIdr, todayBusinessDate } from '@/lib/format';
import { ReasonDialog } from '@/components/finance/reason-dialog';
import { toast } from '@/components/toast';
import { FREELANCE_WAGE_STATUS_VARIANT, freelancePayQueryOptions, type TFreelancePayRow, type TFreelanceWageBrief, voidFreelanceWage } from '@/lib/hr-records-api';
import { usePermission } from '@/lib/use-permission';

type TFreelancePayDay = TFreelancePayRow['days'][number];

const searchSchema = z.object({
	from: z.string().optional().catch(undefined),
	to: z.string().optional().catch(undefined),
});

/** Why a check-in day does or does not count for pay (KL-4): the daily report decides. */
export function dayVerdict(day: Pick<TFreelancePayDay, 'reported' | 'paid'>): 'paid' | 'valid' | 'noReport' {
	if (!day.reported) return 'noReport';
	return day.paid ? 'paid' : 'valid';
}

/**
 * `/hr/freelance-pay/$employeeId` — one freelancer's pay in a period (U-24,
 * decision RU-19): every check-in day with its projects, whether that day's
 * daily report exists, whether it counts (and why not) and whether it is
 * paid; the lump-sum jobs; and the payment history with voided payments and
 * their reasons. Reads the same recap as the list; paying stays with
 * finance on the list.
 */
export const Route = createFileRoute('/_authed/hr/freelance-pay/$employeeId')({
	validateSearch: searchSchema,
	component: FreelancePayDetailPage,
});

function FreelancePayDetailPage() {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const { employeeId } = Route.useParams();
	const search = Route.useSearch();
	const today = todayBusinessDate();
	const from = search.from ?? `${today.slice(0, 8)}01`;
	const to = search.to ?? today;
	const recap = useQuery(freelancePayQueryOptions(from, to));
	const row = recap.data?.rows.find((item) => item.employeeId === employeeId);
	const payments = (row?.wages ?? []).filter((wage) => wage.status === 'paid' || wage.status === 'void');
	const jobs = (row?.wages ?? []).filter((wage) => wage.rateType === 'lump_sum');
	// M09-18: finance voids a paid wage with a reason (moved here from the list, U-24).
	const canPay = usePermission('payment.execute');
	const queryClient = useQueryClient();
	const [voiding, setVoiding] = useState<TFreelanceWageBrief | null>(null);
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

	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-center justify-between gap-2'>
				<Button variant='outline' render={<Link to='/hr/freelance-pay' search={{ from, to }} />} nativeButton={false}>
					<ArrowLeft className='size-4' data-icon='inline-start' />
					{t('hr:freelancePay.back')}
				</Button>
				<span className='text-sm text-muted-foreground'>
					{formatBusinessDate(from, i18n.language)} – {formatBusinessDate(to, i18n.language)}
				</span>
			</div>
			{recap.isPending ? (
				<SectionSkeleton />
			) : recap.isError ? (
				<ErrorState error={recap.error} />
			) : !row ? (
				<EmptyState title={t('hr:freelancePay.notFound')} />
			) : (
				<>
					<div>
						<h1 className='text-2xl font-semibold'>{row.name}</h1>
						<p className='text-sm text-muted-foreground'>
							{row.employeeCode} ·{' '}
							{row.rateType === 'daily' && row.dailyRate !== null
								? t('hr:freelanceRate.dailyAmount', { amount: formatIdr(row.dailyRate) })
								: row.rateType
									? t(`hr:freelanceRate.${row.rateType}`)
									: '—'}
						</p>
					</div>
					<div className='grid gap-3 sm:grid-cols-4'>
						{[
							[t('hr:freelancePay.checkInDays'), String(row.checkInDays)],
							[t('hr:freelancePay.validDays'), String(row.validDays)],
							[t('hr:freelancePay.paidDays'), String(row.paidDays)],
							[t('hr:freelancePay.unpaid'), row.unpaidAmount !== null ? formatIdr(row.unpaidAmount) : t('hr:freelancePay.perJob')],
						].map(([label, value]) => (
							<div key={label} className='rounded-lg border p-4'>
								<div className='text-xl font-semibold tabular-nums'>{value}</div>
								<div className='text-sm text-muted-foreground'>{label}</div>
							</div>
						))}
					</div>

					<Card>
						<CardHeader>
							<CardTitle>{t('hr:freelancePay.daysTitle')}</CardTitle>
							<CardDescription>{t('hr:freelancePay.validDayRule')}</CardDescription>
						</CardHeader>
						<CardContent>
							{row.days.length === 0 ? (
								<p className='text-sm text-muted-foreground'>{t('hr:freelancePay.noDays')}</p>
							) : (
								<table className='w-full text-sm'>
									<thead className='text-left text-xs text-muted-foreground'>
										<tr>
											<th className='py-2'>{t('hr:freelancePay.day')}</th>
											<th>{t('hr:freelancePay.projects')}</th>
											<th>{t('hr:freelancePay.report')}</th>
											<th>{t('hr:freelancePay.verdict')}</th>
										</tr>
									</thead>
									<tbody className='divide-y'>
										{row.days.map((day) => {
											const verdict = dayVerdict(day);
											return (
												<tr key={day.date}>
													<td className='py-2 whitespace-nowrap'>{formatBusinessDate(day.date, i18n.language)}</td>
													<td className='font-mono text-xs'>{day.projects.join(', ')}</td>
													<td>{day.reported ? t('hr:freelancePay.reportFiled') : <span className='text-destructive'>{t('hr:freelancePay.reportMissing')}</span>}</td>
													<td>
														<Badge variant={verdict === 'noReport' ? 'destructive' : verdict === 'paid' ? 'default' : 'secondary'}>{t(`hr:freelancePay.verdictOption.${verdict}`)}</Badge>
													</td>
												</tr>
											);
										})}
									</tbody>
								</table>
							)}
						</CardContent>
					</Card>

					{jobs.length > 0 && (
						<Card>
							<CardHeader>
								<CardTitle>{t('hr:freelancePay.jobsTitle')}</CardTitle>
							</CardHeader>
							<CardContent>
								<ul className='divide-y text-sm'>
									{jobs.map((job) => (
										<li key={job.id} className='flex flex-wrap items-center justify-between gap-2 py-2'>
											<span>{job.description ?? '—'}</span>
											<span className='flex items-center gap-2'>
												<span className='tabular-nums'>{formatIdr(job.amount)}</span>
												<Badge variant={FREELANCE_WAGE_STATUS_VARIANT[job.status]} title={t(`hr:freelanceWage.statusHint.${job.status}`)}>{t(`hr:freelanceWage.status.${job.status}`)}</Badge>
											</span>
										</li>
									))}
								</ul>
							</CardContent>
						</Card>
					)}

					<Card>
						<CardHeader>
							<CardTitle>{t('hr:freelancePay.paymentsTitle')}</CardTitle>
						</CardHeader>
						<CardContent>
							{payments.length === 0 ? (
								<p className='text-sm text-muted-foreground'>{t('hr:freelancePay.noPayments')}</p>
							) : (
								<ul className='divide-y text-sm'>
									{payments.map((wage) => (
										<li key={wage.id} className='flex flex-wrap items-center justify-between gap-2 py-2'>
											<span>
												{wage.paidAt ? new Date(wage.paidAt).toLocaleDateString(i18n.language) : '—'} ·{' '}
												{wage.rateType === 'daily' ? t('hr:freelanceWage.dailyLine', { days: wage.validDays }) : (wage.description ?? '')}
												{wage.status === 'void' && wage.voidReason && <span className='text-muted-foreground'> ({wage.voidReason})</span>}
											</span>
											<span className='flex items-center gap-2'>
												<span className='tabular-nums'>{formatIdr(wage.amount)}</span>
												<Badge variant={FREELANCE_WAGE_STATUS_VARIANT[wage.status]} title={t(`hr:freelanceWage.statusHint.${wage.status}`)}>{t(`hr:freelanceWage.status.${wage.status}`)}</Badge>
												{canPay && wage.status === 'paid' && (
													<Button type='button' size='sm' variant='ghost' className='h-6 px-2' onClick={() => setVoiding(wage)}>
														{t('hr:freelanceWage.void')}
													</Button>
												)}
											</span>
										</li>
									))}
								</ul>
							)}
						</CardContent>
					</Card>
				</>
			)}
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
