import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Camera } from 'lucide-react';
import { NativeSelect, NativeSelectOption } from '@ims-erp/ui/components/native-select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { EmptyState, ErrorState, errorMessage } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { businessDate } from '@/lib/date';
import {
	myWorkReportPeriodQueryOptions,
	myWorkReportsQueryOptions,
	removeMyWorkReportPhoto,
	saveMyWorkReport,
	saveMyWorkReportSummary,
	type TWorkReport,
	type TWorkReportDay,
	uploadMyWorkReportPhoto,
} from '@/lib/portal-api';
import { myProjectsQueryOptions } from '@/lib/project-api';
import { canFile, earliestFilingDate, filedAtTime } from '@/lib/work-report';

/**
 * `/reports` — the daily work report (B-44, LK-1 to LK-4).
 *
 * @remarks
 * Every employee (freelancers too) files one report per working day: what
 * they did, an optional project, hours, photos, obstacles and tomorrow's plan.
 * A missed day can be caught up at most two days later (shown yellow); older
 * days stay missing (red). The weekly report adds up the days automatically;
 * the employee adds a summary and plan, the owner scores it.
 */
export function WorkReportsPage() {
	const { t } = useTranslation('employee');
	const queryClient = useQueryClient();
	const today = businessDate();
	const days = useQuery(myWorkReportsQueryOptions());
	const week = useQuery(myWorkReportPeriodQueryOptions('week', today));
	const projects = useQuery(myProjectsQueryOptions({ status: 'active' }));

	const [reportDate, setReportDate] = useState(today);
	const [workDone, setWorkDone] = useState('');
	const [projectId, setProjectId] = useState('');
	const [hours, setHours] = useState('8');
	const [obstacles, setObstacles] = useState('');
	const [planTomorrow, setPlanTomorrow] = useState('');
	const [current, setCurrent] = useState<TWorkReport | null>(null);
	const [summary, setSummary] = useState<string | null>(null);
	const [plan, setPlan] = useState<string | null>(null);

	const refresh = () => queryClient.invalidateQueries({ queryKey: ['employee-portal', 'work-reports'] });
	const load = (day: TWorkReportDay) => {
		setReportDate(day.date);
		const report = day.report;
		setCurrent(report);
		setWorkDone(report?.workDone ?? '');
		setProjectId(report?.projectId ?? '');
		setHours(report ? String(Number(report.hoursWorked)) : '8');
		setObstacles(report?.obstacles ?? '');
		setPlanTomorrow(report?.planTomorrow ?? '');
	};

	// Open on today's report once the days arrive, so a report filed earlier
	// today shows its text and photos instead of an empty form (B-44-F1).
	const [opened, setOpened] = useState(false);
	// The native file input is hidden behind an app-style button; on a phone
	// the picker still offers the camera or the gallery.
	const photoInput = useRef<HTMLInputElement>(null);
	if (!opened && days.data) {
		setOpened(true);
		load(days.data.find((day) => day.date === today) ?? { date: today, status: 'catchUp', report: null });
	}

	const save = useMutation({
		mutationFn: () =>
			saveMyWorkReport({
				reportDate,
				workDone: workDone.trim(),
				projectId: projectId || null,
				hoursWorked: Number(hours),
				obstacles: obstacles.trim() || null,
				planTomorrow: planTomorrow.trim() || null,
			}),
		onSuccess: async (report) => {
			setCurrent(report);
			toast.success(t('reports.saved'));
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	const upload = useMutation({
		mutationFn: async (files: File[]) => {
			let report = current!;
			for (const file of files) report = await uploadMyWorkReportPhoto(report.id, file);
			return report;
		},
		onSuccess: async (report) => {
			setCurrent(report);
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	const removePhoto = useMutation({
		mutationFn: (photoId: string) => removeMyWorkReportPhoto(current!.id, photoId),
		onSuccess: async (report) => {
			setCurrent(report);
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	const saveSummary = useMutation({
		mutationFn: () =>
			saveMyWorkReportSummary({
				periodType: 'week',
				date: today,
				summary: (summary ?? week.data?.review?.employeeSummary ?? '').trim() || null,
				plan: (plan ?? week.data?.review?.employeePlan ?? '').trim() || null,
			}),
		onSuccess: async () => {
			toast.success(t('reports.summarySaved'));
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	if (days.isPending) return <PageSkeleton />;
	if (days.isError) return <ErrorState error={days.error} />;
	const todayDay = (days.data ?? []).find((day) => day.date === today);
	const editable = canFile(reportDate, today);
	const review = week.data?.review;

	return (
		<div className='flex flex-col gap-4 md:gap-6'>
			<header className='space-y-1'>
				<h1 className='text-xl font-semibold md:text-2xl'>{t('reports.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('reports.subtitle')}</p>
			</header>

			<Card>
				<CardHeader>
					<CardTitle className='text-base'>{t('reports.formTitle', { date: reportDate })}</CardTitle>
					<CardDescription>
						{todayDay?.report
							? t('reports.filedToday', { time: filedAtTime(todayDay.report.submittedAt) })
							: t('reports.notFiledToday')}
					</CardDescription>
				</CardHeader>
				<CardContent>
					<form
						className='space-y-4'
						onSubmit={(event) => {
							event.preventDefault();
							save.mutate();
						}}
					>
						<FieldGroup className='grid gap-4 sm:grid-cols-3'>
							<Field>
								<FieldLabel htmlFor='report-date'>{t('reports.date')}</FieldLabel>
								<Input
									id='report-date'
									type='date'
									min={earliestFilingDate(today)}
									max={today}
									value={reportDate}
									onChange={(event) => {
										const day = (days.data ?? []).find((item) => item.date === event.target.value);
										load(day ?? { date: event.target.value, status: 'catchUp', report: null });
									}}
								/>
								<FieldDescription>{t('reports.dateHint')}</FieldDescription>
							</Field>
							<Field>
								<FieldLabel htmlFor='report-hours'>{t('reports.hours')}</FieldLabel>
								<Input id='report-hours' type='number' step='0.25' min='0' max='24' value={hours} onChange={(event) => setHours(event.target.value)} />
							</Field>
							<Field>
								<FieldLabel htmlFor='report-project'>{t('reports.project')}</FieldLabel>
								<NativeSelect id='report-project' value={projectId} onChange={(event) => setProjectId(event.target.value)}>
									<NativeSelectOption value=''>{t('reports.noProject')}</NativeSelectOption>
									{(projects.data ?? []).map((project) => (
										<NativeSelectOption key={project.id} value={project.id}>
											{project.code} · {project.title}
										</NativeSelectOption>
									))}
								</NativeSelect>
							</Field>
						</FieldGroup>
						<Field>
							<FieldLabel htmlFor='report-work'>{t('reports.workDone')}</FieldLabel>
							<Textarea id='report-work' required rows={4} maxLength={4000} value={workDone} onChange={(event) => setWorkDone(event.target.value)} />
							<FieldDescription>{t('reports.workDoneHint')}</FieldDescription>
						</Field>
						<FieldGroup className='grid gap-4 sm:grid-cols-2'>
							<Field>
								<FieldLabel htmlFor='report-obstacles'>{t('reports.obstacles')}</FieldLabel>
								<Textarea id='report-obstacles' rows={2} maxLength={2000} value={obstacles} onChange={(event) => setObstacles(event.target.value)} />
							</Field>
							<Field>
								<FieldLabel htmlFor='report-plan'>{t('reports.planTomorrow')}</FieldLabel>
								<Textarea id='report-plan' rows={2} maxLength={2000} value={planTomorrow} onChange={(event) => setPlanTomorrow(event.target.value)} />
							</Field>
						</FieldGroup>
						<Button type='submit' disabled={save.isPending || !editable || workDone.trim() === ''}>
							{current ? t('reports.update') : t('reports.submit')}
						</Button>
						{!editable && <p className='text-xs text-destructive'>{t('reports.closed')}</p>}
					</form>

					<div className='mt-6 space-y-2'>
						<p className='text-sm font-medium'>{t('reports.photos')}</p>
						{current ? (
							<>
								<div className='flex flex-wrap gap-2'>
									{current.photos.map((photo) => (
										<div key={photo.id} className='relative'>
											<img src={photo.url} alt={photo.fileName} className='size-20 rounded-md border object-cover' />
											{editable && (
												<Button
													type='button'
													size='sm'
													variant='outline'
													className='absolute right-1 bottom-1 h-6 px-2 text-xs'
													onClick={() => removePhoto.mutate(photo.id)}
												>
													{t('reports.removePhoto')}
												</Button>
											)}
										</div>
									))}
								</div>
								{editable && current.photos.length < 5 && (
									<>
										<input
											ref={photoInput}
											type='file'
											accept='image/jpeg,image/png,image/webp'
											multiple
											hidden
											onChange={(event) => {
												const files = Array.from(event.target.files ?? []).slice(0, 5 - current.photos.length);
												if (files.length > 0) upload.mutate(files);
												event.target.value = '';
											}}
										/>
										<Button
											type='button'
											variant='outline'
											className='w-full sm:w-auto'
											disabled={upload.isPending}
											onClick={() => photoInput.current?.click()}
										>
											<Camera className='size-4' />
											{upload.isPending ? t('reports.uploading') : t('reports.addPhoto')}
										</Button>
									</>
								)}
								<p className='text-xs text-muted-foreground'>{t('reports.photosHint')}</p>
							</>
						) : (
							<p className='text-xs text-muted-foreground'>{t('reports.photosAfterSave')}</p>
						)}
					</div>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle className='text-base'>{t('reports.recentTitle')}</CardTitle>
					<CardDescription>{t('reports.recentHint')}</CardDescription>
				</CardHeader>
				<CardContent>
					{(days.data ?? []).length === 0 ? (
						<EmptyState title={t('reports.empty')} />
					) : (
						<ul className='divide-y rounded-lg border'>
							{(days.data ?? []).map((day) => (
								<li key={day.date} className='flex items-center justify-between gap-2 p-3 text-sm'>
									<div className='min-w-0'>
										<p className='font-medium'>{day.date}</p>
										{day.report && <p className='truncate text-xs text-muted-foreground'>{day.report.workDone}</p>}
									</div>
									<div className='flex items-center gap-2'>
										<DayBadge day={day} />
										{canFile(day.date, today) && (
											<Button size='sm' variant='outline' onClick={() => load(day)}>
												{day.report ? t('reports.edit') : t('reports.fill')}
											</Button>
										)}
									</div>
								</li>
							))}
						</ul>
					)}
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle className='text-base'>{t('reports.weekTitle', { start: week.data?.start ?? '', end: week.data?.end ?? '' })}</CardTitle>
					<CardDescription>{t('reports.weekHint')}</CardDescription>
				</CardHeader>
				<CardContent className='space-y-4'>
					{week.data && (
						<dl className='grid grid-cols-2 gap-2 text-sm sm:grid-cols-4'>
							<Figure label={t('reports.figure.filed')} value={`${week.data.figures.filed}/${week.data.figures.workingDays}`} />
							<Figure label={t('reports.figure.hours')} value={String(week.data.figures.hours)} />
							<Figure label={t('reports.figure.attendance')} value={String(week.data.figures.attendanceDays)} />
							<Figure label={t('reports.figure.tasks')} value={String(week.data.figures.tasksDone + week.data.figures.projectTasksDone)} />
						</dl>
					)}
					<Field>
						<FieldLabel htmlFor='week-summary'>{t('reports.summary')}</FieldLabel>
						<Textarea id='week-summary' rows={3} maxLength={4000} value={summary ?? review?.employeeSummary ?? ''} onChange={(event) => setSummary(event.target.value)} />
					</Field>
					<Field>
						<FieldLabel htmlFor='week-plan'>{t('reports.plan')}</FieldLabel>
						<Textarea id='week-plan' rows={2} maxLength={4000} value={plan ?? review?.employeePlan ?? ''} onChange={(event) => setPlan(event.target.value)} />
					</Field>
					<Button variant='outline' disabled={saveSummary.isPending} onClick={() => saveSummary.mutate()}>
						{t('reports.saveSummary')}
					</Button>
					{review?.reviewedAt ? (
						<p className='text-sm'>
							{t('reports.scored', {
								attendance: review.scoreAttendance ?? '-',
								timeliness: review.scoreTimeliness ?? '-',
								quality: review.scoreQuality ?? '-',
								completeness: review.scoreCompleteness ?? '-',
							})}
							{review.reviewerComment ? ` — ${review.reviewerComment}` : ''}
						</p>
					) : (
						<p className='text-xs text-muted-foreground'>{t('reports.notScored')}</p>
					)}
				</CardContent>
			</Card>
		</div>
	);
}

function DayBadge({ day }: { day: TWorkReportDay }) {
	const { t } = useTranslation('employee');
	if (day.status === 'filed') return <Badge variant='secondary'>{t('reports.status.filed', { time: filedAtTime(day.report!.submittedAt) })}</Badge>;
	if (day.status === 'catchUp') return <Badge className='bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100'>{t('reports.status.catchUp')}</Badge>;
	if (day.status === 'leave') return <Badge variant='outline'>{t('reports.status.leave')}</Badge>;
	return <Badge variant='destructive'>{t('reports.status.missing')}</Badge>;
}

function Figure({ label, value }: { label: string; value: string }) {
	return (
		<div className='rounded-md border p-2'>
			<dt className='text-xs text-muted-foreground'>{label}</dt>
			<dd className='font-medium'>{value}</dd>
		</div>
	);
}

export const Route = createFileRoute('/_authed/reports')({
	component: WorkReportsPage,
});
