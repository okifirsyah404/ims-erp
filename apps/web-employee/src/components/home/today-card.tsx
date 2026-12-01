import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Building2, MapPin, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { errorMessage } from '@/components/empty-state';
import { toast } from '@/components/toast';
import { businessDate } from '@/lib/date';
import { checkIn, checkOut, myContextQueryOptions, myScheduleQueryOptions, myTodayQueryOptions } from '@/lib/portal-api';
import { mySiteAttendanceQueryOptions } from '@/lib/project-api';

/** Clock time in Asia/Jakarta, "08.05". */
function jakartaTime(value: string, language: string): string {
	return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'id-ID', {
		timeZone: 'Asia/Jakarta',
		hour: '2-digit',
		minute: '2-digit',
	}).format(new Date(value));
}

/**
 * The "Hari ini" card at the top of Beranda (PK-10, KL 6.1): it follows the
 * state of the day.
 *
 * @remarks
 * - On leave: "Cuti hari ini", no attendance buttons.
 * - With field work (an open task in an active project, any placement): each
 *   project with its own site check-in or the visit already made (time,
 *   distance), plus a small link to the office check-in for a day that starts
 *   at the office.
 * - Otherwise the office check-in: Masuk / Pulang and the shift from the
 *   schedule, or the time already recorded.
 *
 * The site check-in itself stays on the project page (selfie and GPS).
 */
export function TodayCard() {
	const { t, i18n } = useTranslation('employee');
	const queryClient = useQueryClient();
	const today = businessDate();
	const context = useQuery(myContextQueryOptions);
	const attendance = useQuery(myTodayQueryOptions);
	const schedule = useQuery(myScheduleQueryOptions(today));
	const visits = useQuery(mySiteAttendanceQueryOptions({}));

	const refresh = () => queryClient.invalidateQueries({ queryKey: ['employee-portal'] });
	const officeIn = useMutation({
		mutationFn: checkIn,
		onSuccess: async () => {
			toast.success(t('today.checkedIn'));
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	const officeOut = useMutation({
		mutationFn: checkOut,
		onSuccess: async () => {
			toast.success(t('today.checkedOut'));
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	const record = attendance.data?.record ?? null;
	const projects = context.data?.activeTaskProjects ?? [];
	const todayVisits = (visits.data ?? []).filter((visit) => visit.businessDate === today);
	const shift = schedule.data?.rows[0]?.cells[today] ?? null;

	let body: React.ReactNode;
	let Icon = Sun;
	if (record?.status === 'leave') {
		body = (
			<>
				<Badge variant='secondary'>{t('today.leave')}</Badge>
				<p className='text-muted-foreground'>{t('today.leaveHint')}</p>
			</>
		);
	} else if (projects.length > 0) {
		Icon = MapPin;
		body = (
			<>
				<p className='font-medium'>
					{projects.length === 1 ? t('today.fieldOne', { project: projects[0]!.title }) : t('today.fieldMany')}
				</p>
				<ul className='space-y-2'>
					{projects.map((project) => {
						const visit = todayVisits.find((row) => row.projectId === project.id);
						return (
							<li key={project.id} className='flex flex-wrap items-center justify-between gap-2'>
								<div className='min-w-0'>
									{projects.length > 1 ? <p className='truncate'>{project.title}</p> : null}
									{visit ? (
										<p className='text-muted-foreground text-xs'>
											{t('today.presentSite', {
												time: jakartaTime(visit.checkInAt, i18n.language),
												project: project.title,
												distance: Math.round(Number(visit.distanceMeters)),
											})}
										</p>
									) : (
										<p className='text-muted-foreground text-xs'>{project.code}</p>
									)}
								</div>
								<Button
									size='sm'
									variant={visit ? 'outline' : 'default'}
									render={<Link to='/projects/$projectId' params={{ projectId: project.id }} />}
								>
									{visit && !visit.checkOutAt ? t('today.siteCheckOut') : visit ? t('today.siteOpen') : t('today.siteCheckIn')}
								</Button>
							</li>
						);
					})}
				</ul>
				<p className='text-muted-foreground text-xs'>{t('today.fieldHint')}</p>
				<Link to='/attendance' className='text-primary text-xs underline-offset-4 hover:underline'>
					{record?.checkIn ? t('today.presentOffice', { time: record.checkIn }) : t('today.officeLink')}
				</Link>
			</>
		);
	} else {
		Icon = Building2;
		body = (
			<>
				<p className='font-medium'>{t('today.office')}</p>
				{shift && !shift.isDayOff && (shift.shiftStart || shift.shiftEnd) ? (
					<p className='text-muted-foreground text-xs'>
						{t('today.shift', { start: shift.shiftStart ?? '—', end: shift.shiftEnd ?? '—' })}
					</p>
				) : null}
				{record?.checkIn ? (
					<p>
						{t('today.presentOffice', { time: record.checkIn })}
						{record.checkOut ? ` · ${t('today.left', { time: record.checkOut })}` : ''}
					</p>
				) : (
					<p className='text-muted-foreground'>{t('attendance.notCheckedIn')}</p>
				)}
				<div className='flex flex-wrap gap-2'>
					{!record?.checkIn ? (
						<Button size='sm' disabled={officeIn.isPending} onClick={() => officeIn.mutate()}>
							{t('today.in')}
						</Button>
					) : !record.checkOut ? (
						<Button size='sm' variant='outline' disabled={officeOut.isPending} onClick={() => officeOut.mutate()}>
							{t('today.out')}
						</Button>
					) : null}
				</div>
			</>
		);
	}

	return (
		<Card>
			<CardHeader className='flex-row items-center justify-between'>
				<CardTitle className='text-base'>{t('today.title')}</CardTitle>
				<Icon className='size-4 text-muted-foreground' />
			</CardHeader>
			<CardContent className='space-y-2 text-sm'>{body}</CardContent>
		</Card>
	);
}
