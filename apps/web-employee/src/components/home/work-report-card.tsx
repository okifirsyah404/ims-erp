import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { NotebookPen } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { businessDate } from '@/lib/date';
import { formatBusinessDate } from '@/lib/format';
import { myWorkReportsQueryOptions } from '@/lib/portal-api';
import { filedAtTime } from '@/lib/work-report';

/**
 * The daily report on Beranda (PH-LAPHARIAN, B-44, KL 6.1): today's report
 * filed (with the time) or not (with the button to fill it), and the earlier
 * days that can still be caught up, marked yellow. The rules (two days back,
 * leave days) are the backend's; this card only reads the day list.
 */
export function WorkReportCard() {
	const { t, i18n } = useTranslation('employee');
	const today = businessDate();
	const days = useQuery(myWorkReportsQueryOptions());
	const todayDay = (days.data ?? []).find((day) => day.date === today);
	const catchUp = (days.data ?? []).filter((day) => day.date !== today && day.status === 'catchUp');

	return (
		<Card>
			<CardHeader className='flex-row items-center justify-between'>
				<CardTitle className='text-base'>{t('home.reportCard')}</CardTitle>
				<NotebookPen className='size-4 text-muted-foreground' />
			</CardHeader>
			<CardContent className='space-y-2 text-sm'>
				{todayDay?.status === 'leave' ? (
					<Badge variant='secondary'>{t('reports.status.leave')}</Badge>
				) : todayDay?.report ? (
					<p>{t('reports.filedToday', { time: filedAtTime(todayDay.report.submittedAt) })}</p>
				) : (
					<>
						<p className='text-muted-foreground'>{t('reports.notFiledToday')}</p>
						<Button size='sm' render={<Link to='/reports' />}>
							{t('home.reportFill')}
						</Button>
					</>
				)}
				{catchUp.length > 0 ? (
					<div className='flex flex-wrap items-center gap-1' title={t('home.reportCatchUpHint')}>
						<span className='text-muted-foreground text-xs'>{t('home.reportCatchUp')}</span>
						{catchUp.map((day) => (
							<Link key={day.date} to='/reports'>
								<Badge className='bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-900/40 dark:text-amber-100'>
									{formatBusinessDate(day.date, i18n.language)}
								</Badge>
							</Link>
						))}
					</div>
				) : null}
			</CardContent>
		</Card>
	);
}
