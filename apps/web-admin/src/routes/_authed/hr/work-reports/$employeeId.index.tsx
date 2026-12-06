import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, FileDown } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field } from '@ims-erp/ui/components/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { WorkReportDocument } from '@/components/hr/work-report-document';
import { SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { todayBusinessDate } from '@/lib/format';
import { reviewWorkReport, workReportPeriodQueryOptions } from '@/lib/hr-records-api';
import { useActiveOrganizationId } from '@/lib/use-active-organization';
import { useCallerOrgRoles } from '@/lib/use-caller-org-roles';

const ASPECTS = ['attendance', 'timeliness', 'quality', 'completeness'] as const;
type TAspect = (typeof ASPECTS)[number];
const SCORES = [1, 2, 3, 4, 5] as const;

const searchSchema = z.object({
	from: z.string().optional().catch(undefined),
	to: z.string().optional().catch(undefined),
	/** The list's filters, to restore them on "Back" (RU-17). */
	back: z.string().optional().catch(undefined),
});

/** A period shown on this page: a month when the list range is a whole month, else the week of its start. */
export function periodOf(from: string | undefined, to: string | undefined, today: string): { periodType: 'week' | 'month'; date: string } {
	const start = from ?? today;
	if (from && to && from.endsWith('-01') && to.slice(0, 7) === from.slice(0, 7) && to.slice(8) >= '28') return { periodType: 'month', date: from };
	return { periodType: 'week', date: start };
}

/**
 * `/hr/work-reports/$employeeId` — one employee's work report on its own page
 * (U-22, decision RU-17): the period (week or month), the figures, every day
 * with its status and the work done, the employee's summary and plan, the
 * owner's review with labelled 1–5 choices and a comment, and the PDF. "Back"
 * returns to the list with its filters.
 */
export const Route = createFileRoute('/_authed/hr/work-reports/$employeeId/')({
	validateSearch: searchSchema,
	component: WorkReportDetailPage,
});

function WorkReportDetailPage() {
	const { t } = useTranslation(['hr', 'common']);
	const { employeeId } = Route.useParams();
	const search = Route.useSearch();
	const initial = periodOf(search.from, search.to, todayBusinessDate());
	const [periodType, setPeriodType] = useState<'week' | 'month'>(initial.periodType);
	const [date, setDate] = useState(initial.date);
	const period = useQuery(workReportPeriodQueryOptions(employeeId, periodType, date));
	const back = (() => {
		try {
			return search.back ? (JSON.parse(search.back) as Record<string, unknown>) : {};
		} catch {
			return {};
		}
	})();

	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-center justify-between gap-2 print:hidden'>
				<Button variant='outline' render={<Link to='/hr/work-reports' search={back as never} />} nativeButton={false}>
					<ArrowLeft className='size-4' data-icon='inline-start' />
					{t('hr:workReports.back')}
				</Button>
				<div className='flex flex-wrap items-end gap-2'>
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
					<Button variant='outline' render={<Link to='/hr/work-reports/$employeeId/print' params={{ employeeId }} search={{ periodType, date }} />} nativeButton={false}>
						<FileDown className='size-4' data-icon='inline-start' />
						{t('hr:workReports.pdf')}
					</Button>
				</div>
			</div>
			{period.isPending ? (
				<SectionSkeleton />
			) : period.isError ? (
				<ErrorState error={period.error} />
			) : (
				<>
					<Card>
						<CardContent className='pt-6'>
							<WorkReportDocument period={period.data} />
						</CardContent>
					</Card>
					<ReviewCard employeeId={employeeId} periodType={periodType} date={date} review={period.data.review} />
				</>
			)}
		</div>
	);
}

/** The owner's review: 1–5 per aspect as labelled choices (D47), not a bare "1–5" dropdown. */
function ReviewCard({
	employeeId,
	periodType,
	date,
	review,
}: {
	employeeId: string;
	periodType: 'week' | 'month';
	date: string;
	review: { scoreAttendance: number | null; scoreTimeliness: number | null; scoreQuality: number | null; scoreCompleteness: number | null; reviewerComment: string | null } | null;
}) {
	const { t } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const { callerRoles } = useCallerOrgRoles(useActiveOrganizationId());
	const isOwner = callerRoles.includes('owner');
	const stored: Record<TAspect, number | null> = {
		attendance: review?.scoreAttendance ?? null,
		timeliness: review?.scoreTimeliness ?? null,
		quality: review?.scoreQuality ?? null,
		completeness: review?.scoreCompleteness ?? null,
	};
	const [scores, setScores] = useState<Record<TAspect, number | null>>(stored);
	const [comment, setComment] = useState(review?.reviewerComment ?? '');
	const [error, setError] = useState<string | null>(null);

	const save = useMutation({
		mutationFn: () =>
			reviewWorkReport(employeeId, {
				periodType,
				date,
				scores: { attendance: scores.attendance!, timeliness: scores.timeliness!, quality: scores.quality!, completeness: scores.completeness! },
				comment: comment.trim() || null,
			}),
		onSuccess: async () => {
			toast.success(t('hr:workReports.reviewSaved'));
			await queryClient.invalidateQueries({ queryKey: ['hr', 'work-reports'] });
		},
		onError: (cause: Error) => setError(cause.message),
	});

	return (
		<Card className='print:hidden'>
			<CardHeader>
				<CardTitle>{t('hr:workReports.reviewTitle')}</CardTitle>
				<CardDescription>{isOwner ? t('hr:workReports.reviewHint') : t('hr:workReports.ownerOnly')}</CardDescription>
			</CardHeader>
			{isOwner && (
				<CardContent>
					<form
						noValidate
						className='flex flex-col gap-4'
						onSubmit={(event) => {
							event.preventDefault();
							setError(null);
							if (ASPECTS.some((aspect) => scores[aspect] === null)) {
								setError(t('hr:workReports.scoreAll'));
								return;
							}
							save.mutate();
						}}
					>
						{ASPECTS.map((aspect) => (
							<fieldset key={aspect} className='flex flex-col gap-2'>
								<legend className='text-sm font-medium'>
									{t(`hr:workReports.aspect.${aspect}`)} <span className='text-destructive'>*</span>
								</legend>
								<div className='flex flex-wrap gap-2'>
									{SCORES.map((score) => (
										<label
											key={score}
											className='flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent'
										>
											<input type='radio' name={`score-${aspect}`} checked={scores[aspect] === score} onChange={() => setScores((current) => ({ ...current, [aspect]: score }))} />
											<span className='font-medium tabular-nums'>{score}</span>
											<span className='text-muted-foreground'>{t(`hr:workReports.scoreLabel.${score}`)}</span>
										</label>
									))}
								</div>
							</fieldset>
						))}
						<Field>
							<FieldLabel htmlFor='review-comment' optional>
								{t('hr:workReports.comment')}
							</FieldLabel>
							<Textarea id='review-comment' rows={3} maxLength={4000} value={comment} onChange={(event) => setComment(event.target.value)} />
						</Field>
						{error && (
							<p role='alert' className='text-sm text-destructive'>
								{error}
							</p>
						)}
						<div className='flex justify-end'>
							<Button type='submit' disabled={save.isPending}>
								{save.isPending ? t('common:action.saving') : t('hr:workReports.saveReview')}
							</Button>
						</div>
					</form>
				</CardContent>
			)}
		</Card>
	);
}
