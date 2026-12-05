import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { ExternalLink } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldGroup } from '@ims-erp/ui/components/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { WorkReportDocument } from '@/components/hr/work-report-document';
import { SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { formatBusinessDate, todayBusinessDate } from '@/lib/format';
import { reviewWorkReport, workReportPeriodQueryOptions, workReportRecapQueryOptions, type TWorkReportRecapRow } from '@/lib/hr-records-api';
import { useActiveOrganizationId } from '@/lib/use-active-organization';
import { useCallerOrgRoles } from '@/lib/use-caller-org-roles';

/** Monday of the week holding a business date. */
function weekStart(date: string): string {
	const value = new Date(`${date}T00:00:00Z`);
	value.setUTCDate(value.getUTCDate() - ((value.getUTCDay() + 6) % 7));
	return value.toISOString().slice(0, 10);
}

const ASPECTS = ['attendance', 'timeliness', 'quality', 'completeness'] as const;

/**
 * `/hr/work-reports` — daily work reports, HR and owner side (B-44): who
 * filed and who did not in a period (LK-3), one employee's weekly or monthly
 * report with every daily report (LK-4), the owner's 1 to 5 scores (LK-5,
 * LK-6) and the printable PDF per employee (LK-7).
 */
export const Route = createFileRoute('/_authed/hr/work-reports/')({
	component: WorkReportsPage,
});

function WorkReportsPage() {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const today = todayBusinessDate();
	const [from, setFrom] = useState(weekStart(today));
	const [to, setTo] = useState(today);
	const [selected, setSelected] = useState<string | null>(null);
	const valid = from !== '' && to !== '' && from <= to;
	const recap = useQuery({ ...workReportRecapQueryOptions(from, to), enabled: valid });
	// The detail opens under a long table: bring it into view (B-44-F3).
	const detailRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (selected) detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}, [selected]);
	const columns = useMemo<ColumnDef<DataTableFeatures, TWorkReportRecapRow, CellData>[]>(
		() => [
			{
				id: 'employee',
				header: t('hr:workReports.employee'),
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.fullName}</div>
						<div className='text-muted-foreground text-xs'>
							{row.original.employeeCode} · {t(`hr:placement.${row.original.placement as 'office' | 'field'}`)}
						</div>
					</>
				),
			},
			{
				accessorKey: 'filed',
				header: t('hr:workReports.filed'),
				meta: { align: 'right' },
			},
			{
				accessorKey: 'late',
				header: () => <span title={t('hr:workReports.lateHint')}>{t('hr:workReports.late')}</span>,
				meta: { align: 'right' },
			},
			{
				id: 'missing',
				header: () => <span title={t('hr:workReports.missingHint')}>{t('hr:workReports.missing')}</span>,
				meta: { cellClassName: 'max-w-md whitespace-normal' },
				cell: ({ row }) =>
					row.original.missingDates.length === 0 ? (
						<Badge variant='secondary'>{t('hr:workReports.complete')}</Badge>
					) : (
						<span className='text-destructive text-xs'>
							{row.original.missingDates.map((date) => formatBusinessDate(date, i18n.language)).join(', ')}
						</span>
					),
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('hr:workReports.open')}
						actions={[
							{
								key: 'open',
								label: t('hr:workReports.open'),
								icon: ExternalLink,
								onSelect: () => setSelected(row.original.employeeId),
							},
						]}
					/>
				),
			},
		],
		[t, i18n.language],
	);

	return (
		<div className='flex flex-col gap-6'>
			<div>
				<h1 className='font-semibold text-2xl tracking-tight'>{t('hr:workReports.title')}</h1>
				<p className='text-muted-foreground text-sm'>{t('hr:workReports.description')}</p>
			</div>
			<div className='flex flex-wrap items-end gap-3'>
				<DatePicker className='w-44' aria-label={t('hr:workReports.from')} value={from} onChange={setFrom} />
				<DatePicker className='w-44' aria-label={t('hr:workReports.to')} min={from} value={to} onChange={setTo} />
			</div>
			<DataTableCard>
				{!valid ? null : recap.isError ? (
					<ErrorState error={recap.error} />
				) : (
					<DataTable
						columns={columns}
						data={recap.data ?? []}
						getRowId={(row) => row.employeeId}
						loading={recap.isPending}
						empty={<EmptyState title={t('hr:workReports.empty')} size='sm' />}
						rowClassName={(row) => (selected === row.employeeId ? 'bg-muted/50' : undefined)}
					/>
				)}
			</DataTableCard>
			{selected && (
				<div ref={detailRef} className='scroll-mt-20'>
					<EmployeePeriod employeeId={selected} />
				</div>
			)}
		</div>
	);
}

function EmployeePeriod({ employeeId }: { employeeId: string }) {
	const { t } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const { callerRoles } = useCallerOrgRoles(useActiveOrganizationId());
	const isOwner = callerRoles.includes('owner');
	const [periodType, setPeriodType] = useState<'week' | 'month'>('week');
	const [date, setDate] = useState(todayBusinessDate());
	const period = useQuery(workReportPeriodQueryOptions(employeeId, periodType, date));
	const [scores, setScores] = useState<Record<(typeof ASPECTS)[number], string>>({ attendance: '', timeliness: '', quality: '', completeness: '' });
	const [comment, setComment] = useState<string | null>(null);

	const review = useMutation({
		mutationFn: () =>
			reviewWorkReport(employeeId, {
				periodType,
				date,
				scores: {
					attendance: Number(scores.attendance || period.data?.review?.scoreAttendance),
					timeliness: Number(scores.timeliness || period.data?.review?.scoreTimeliness),
					quality: Number(scores.quality || period.data?.review?.scoreQuality),
					completeness: Number(scores.completeness || period.data?.review?.scoreCompleteness),
				},
				comment: (comment ?? period.data?.review?.reviewerComment ?? '').trim() || null,
			}),
		onSuccess: async () => {
			toast.success(t('hr:workReports.reviewSaved'));
			await queryClient.invalidateQueries({ queryKey: ['hr', 'work-reports'] });
		},
		onError: (error: Error) => toast.error(error.message),
	});
	const current = (aspect: (typeof ASPECTS)[number]) => {
		const stored = period.data?.review;
		const value =
			aspect === 'attendance' ? stored?.scoreAttendance : aspect === 'timeliness' ? stored?.scoreTimeliness : aspect === 'quality' ? stored?.scoreQuality : stored?.scoreCompleteness;
		return scores[aspect] || (value ? String(value) : '');
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{period.data ? period.data.employee.fullName : t('hr:workReports.periodTitle')}</CardTitle>
				<CardDescription>{t('hr:workReports.periodHint')}</CardDescription>
			</CardHeader>
			<CardContent className='flex flex-col gap-6'>
				<div className='flex flex-wrap items-end gap-3 print:hidden'>
					<Select value={periodType} onValueChange={(value: string | null) => setPeriodType((value ?? 'week') as 'week' | 'month')}>
						<SelectTrigger className='w-40' aria-label={t('hr:workReports.periodType')}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='week'>{t('hr:workReports.week')}</SelectItem>
							<SelectItem value='month'>{t('hr:workReports.month')}</SelectItem>
						</SelectContent>
					</Select>
					<DatePicker className='w-44' aria-label={t('hr:workReports.periodDate')} value={date} onChange={setDate} />
					<Button
						variant='outline'
						render={<Link to='/hr/work-reports/$employeeId/print' params={{ employeeId }} search={{ periodType, date }} />}
						nativeButton={false}
					>
						{t('hr:workReports.pdf')}
					</Button>
				</div>
				{period.isPending ? (
					<SectionSkeleton />
				) : period.isError ? (
					<ErrorState error={period.error} />
				) : period.data ? (
					<>
						<WorkReportDocument period={period.data} />
						<div className='space-y-3 border-t pt-4'>
							<h3 className='font-medium'>{t('hr:workReports.reviewTitle')}</h3>
							{isOwner ? (
								<form
									className='space-y-3'
									onSubmit={(event) => {
										event.preventDefault();
										review.mutate();
									}}
								>
									<FieldGroup className='grid gap-3 sm:grid-cols-4'>
										{ASPECTS.map((aspect) => (
											<Field key={aspect}>
												<FieldLabel htmlFor={`score-${aspect}`}>{t(`hr:workReports.aspect.${aspect}`)}</FieldLabel>
												<Select value={current(aspect)} onValueChange={(value: string | null) => setScores((prev) => ({ ...prev, [aspect]: value ?? '' }))}>
													<SelectTrigger id={`score-${aspect}`} className='w-full'>
														<SelectValue placeholder='1–5' />
													</SelectTrigger>
													<SelectContent>
														{['1', '2', '3', '4', '5'].map((value) => (
															<SelectItem key={value} value={value}>
																{value}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											</Field>
										))}
									</FieldGroup>
									<Field>
										<FieldLabel htmlFor='score-comment' optional>
											{t('hr:workReports.comment')}
										</FieldLabel>
										<Textarea
											id='score-comment'
											rows={3}
											maxLength={4000}
											value={comment ?? period.data.review?.reviewerComment ?? ''}
											onChange={(event) => setComment(event.target.value)}
										/>
									</Field>
									<p className='text-muted-foreground text-xs'>{t('hr:workReports.reviewHint')}</p>
									<Button type='submit' disabled={review.isPending || ASPECTS.some((aspect) => current(aspect) === '')}>
										{t('hr:workReports.saveReview')}
									</Button>
								</form>
							) : (
								<p className='text-muted-foreground text-sm'>{t('hr:workReports.ownerOnly')}</p>
							)}
						</div>
					</>
				) : null}
			</CardContent>
		</Card>
	);
}
