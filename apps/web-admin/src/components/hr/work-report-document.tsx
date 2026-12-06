import { useTranslation } from 'react-i18next';
import type { TWorkReportPeriod } from '@/lib/hr-records-api';
import { formatBusinessDateLong } from '@/lib/format';

/**
 * One employee's weekly or monthly work report as a printable page (B-44,
 * LK-7): the automatic figures, every daily report, the employee's summary
 * and plan, and the owner's scores. Printed to PDF from the browser.
 */
export function WorkReportDocument({ period }: { period: TWorkReportPeriod }) {
	const { t, i18n } = useTranslation(['hr']);
	const review = period.review;
	const figures = period.figures;
	return (
		<article className='space-y-6 text-sm'>
			<header className='space-y-1 border-b pb-3'>
				<h1 className='text-xl font-semibold'>
					{t(period.periodType === 'week' ? 'hr:workReports.weeklyTitle' : 'hr:workReports.monthlyTitle')}
				</h1>
				<p>
					{period.employee.fullName} · {period.employee.employeeCode} ·{' '}
					{formatBusinessDateLong(period.start, i18n.language)} – {formatBusinessDateLong(period.end, i18n.language)}
				</p>
			</header>
			<section className='grid grid-cols-2 gap-2 sm:grid-cols-5'>
				{(
					[
						['hr:workReports.figure.filed', `${figures.filed}/${figures.workingDays}`],
						['hr:workReports.figure.late', String(figures.late)],
						['hr:workReports.figure.hours', String(figures.hours)],
						['hr:workReports.figure.attendance', String(figures.attendanceDays)],
						['hr:workReports.figure.leave', String(figures.leaveDays)],
						['hr:workReports.figure.overtime', String(figures.overtimeHours)],
						['hr:workReports.figure.tasks', String(figures.tasksDone)],
						['hr:workReports.figure.projectTasks', String(figures.projectTasksDone)],
					] as const
				).map(([label, value]) => (
					<div key={label} className='rounded border p-2'>
						<div className='text-xs text-muted-foreground'>{t(label)}</div>
						<div className='font-medium'>{value}</div>
					</div>
				))}
			</section>
			<section className='space-y-2'>
				<h2 className='font-semibold'>{t('hr:workReports.dailyTitle')}</h2>
				<table className='w-full border-collapse text-left'>
					<thead>
						<tr className='border-b'>
							<th className='py-1 pr-2'>{t('hr:workReports.date')}</th>
							<th className='py-1 pr-2'>{t('hr:workReports.workDone')}</th>
							<th className='py-1 pr-2 text-right'>{t('hr:workReports.hours')}</th>
						</tr>
					</thead>
					<tbody>
						{period.days.map((day) => (
							<tr key={day.date} className='border-b align-top'>
								<td className='py-1 pr-2 whitespace-nowrap'>{formatBusinessDateLong(day.date, i18n.language)}</td>
								<td className='py-1 pr-2'>
									{day.report ? (
										<>
											<div>{day.report.workDone}</div>
											{day.report.obstacles && (
												<div className='text-xs text-muted-foreground'>
													{t('hr:workReports.obstacles')}: {day.report.obstacles}
												</div>
											)}
											{day.report.isLate && <div className='text-xs text-amber-700'>{t('hr:workReports.lateFiled')}</div>}
										</>
									) : (
										<span className='text-muted-foreground'>{t(`hr:workReports.status.${day.status}`)}</span>
									)}
								</td>
								<td className='py-1 pr-2 text-right'>{day.report ? Number(day.report.hoursWorked) : '—'}</td>
							</tr>
						))}
					</tbody>
				</table>
			</section>
			<section className='grid gap-4 sm:grid-cols-2'>
				<div>
					<h2 className='font-semibold'>{t('hr:workReports.employeeSummary')}</h2>
					<p className='whitespace-pre-line'>{review?.employeeSummary || '—'}</p>
					<h2 className='mt-2 font-semibold'>{t('hr:workReports.employeePlan')}</h2>
					<p className='whitespace-pre-line'>{review?.employeePlan || '—'}</p>
				</div>
				<div>
					<h2 className='font-semibold'>{t('hr:workReports.scoresTitle')}</h2>
					{review?.reviewedAt ? (
						<ul>
							<li>{t('hr:workReports.aspect.attendance')}: {review.scoreAttendance}</li>
							<li>{t('hr:workReports.aspect.timeliness')}: {review.scoreTimeliness}</li>
							<li>{t('hr:workReports.aspect.quality')}: {review.scoreQuality}</li>
							<li>{t('hr:workReports.aspect.completeness')}: {review.scoreCompleteness}</li>
							{review.reviewerComment && <li className='mt-1 whitespace-pre-line'>{review.reviewerComment}</li>}
						</ul>
					) : (
						<p className='text-muted-foreground'>{t('hr:workReports.notScored')}</p>
					)}
				</div>
			</section>
		</article>
	);
}
