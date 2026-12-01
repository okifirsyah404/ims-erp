import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent } from '@ims-erp/ui/components/card';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { formatBusinessDate, formatIdr } from '@/lib/format';
import { freelanceWageStatusLabel, FREELANCE_WAGE_STATUS_VARIANT } from '@/lib/labels';
import { myFreelanceWagesQueryOptions } from '@/lib/portal-api';

/**
 * `/wages` — the caller's freelance wages (M09-18, KL-4).
 *
 * @remarks
 * Read-only and session-scoped (`/human-resources/me/freelance-wages`): the
 * employee comes from the session. Each wage shows the days or the job it
 * paid and its status, so a freelancer sees when finance paid them. Which
 * employees see this menu entry is PK-10's (placement and employment type).
 */
export function WagesPage() {
	const { t, i18n } = useTranslation('employee');
	const [page, setPage] = useState(1);
	const wages = useQuery(myFreelanceWagesQueryOptions(page));
	const rows = wages.data?.data ?? [];
	const totalPages = wages.data?.pagination.totalPages ?? 1;
	// RF-32: what each status means and what happens next.
	const statusHint = {
		recorded: t('wages.statusHint.recorded'),
		paid: t('wages.statusHint.paid'),
		void: t('wages.statusHint.void'),
	};

	return (
		<div className='flex flex-col gap-4 md:gap-6'>
			<header className='space-y-1'>
				<h1 className='text-xl font-semibold md:text-2xl'>{t('wages.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('wages.subtitle')}</p>
			</header>

			{wages.isPending ? (
				<PageSkeleton cards={1} />
			) : wages.isError ? (
				<ErrorState error={wages.error} />
			) : rows.length === 0 ? (
				<EmptyState title={t('wages.empty')} description={t('wages.emptyHint')} bordered />
			) : (
				<>
					<ul className='grid gap-2 md:grid-cols-2'>
						{rows.map((wage) => (
							<li key={wage.id}>
								<Card>
									<CardContent className='space-y-2 p-4'>
										<div className='flex flex-wrap items-center justify-between gap-2'>
											<p className='font-medium'>{formatIdr(wage.amount)}</p>
											<Badge variant={FREELANCE_WAGE_STATUS_VARIANT[wage.status]} title={statusHint[wage.status]}>
												{freelanceWageStatusLabel(t, wage.status)}
											</Badge>
										</div>
										{wage.rateType === 'daily' ? (
											<p className='text-sm'>
												{t('wages.daily', {
													days: wage.validDays,
													rate: formatIdr(wage.dailyRate ?? 0),
													from: formatBusinessDate(wage.periodFrom, i18n.language),
													to: formatBusinessDate(wage.periodTo, i18n.language),
												})}
											</p>
										) : (
											<p className='text-sm'>{t('wages.job', { job: wage.description ?? '' })}</p>
										)}
										{wage.days.length > 0 && (
											<p className='text-xs text-muted-foreground'>
												{wage.days.map((day) => `${formatBusinessDate(day.workDate, i18n.language)} (${day.projectCodes})`).join(' · ')}
											</p>
										)}
										{wage.status === 'paid' && wage.paidAt && (
											<p className='text-xs text-muted-foreground'>
												{t('wages.paidOn', { date: new Date(wage.paidAt).toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'id-ID') })}
											</p>
										)}
										{wage.status === 'void' && wage.voidReason && (
											<p className='text-xs text-muted-foreground'>{t('wages.voidReason', { reason: wage.voidReason })}</p>
										)}
									</CardContent>
								</Card>
							</li>
						))}
					</ul>
					{totalPages > 1 && (
						<div className='flex items-center justify-end gap-2'>
							<Button size='sm' variant='outline' disabled={page <= 1} onClick={() => setPage(page - 1)}>
								{t('wages.previous')}
							</Button>
							<span className='text-sm text-muted-foreground'>{t('wages.page', { page, total: totalPages })}</span>
							<Button size='sm' variant='outline' disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
								{t('wages.next')}
							</Button>
						</div>
					)}
				</>
			)}
		</div>
	);
}

export const Route = createFileRoute('/_authed/wages')({
	component: WagesPage,
});
