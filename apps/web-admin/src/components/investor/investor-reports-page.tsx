import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { FileBarChart, Megaphone, Pencil, Plus, RefreshCw, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Input } from '@ims-erp/ui/components/input';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { useConfirm } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { RequiredLegend } from '@/components/form/field-label';
import { FormField } from '@/components/form/form-field';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { formatDateTime, formatIdr, todayBusinessDate } from '@/lib/format';
import {
	createInvestorReport,
	INVESTOR_KEY,
	investorReportsQueryOptions,
	publishInvestorReport,
	type TInvestorReport,
	updateInvestorReport,
	withdrawInvestorReport,
} from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

import { HintHeader, InvestorPageHeader, StatusBadge, useActionError, useInvestorLabels } from './investor-shared';

const PAGE_SIZE = 20;

/**
 * Investor reports (`/finance/investors/reports`): the minimal yearly summary
 * (revenue, profit after tax of the locked months, profit shared) that the
 * owner publishes to the investor portal (IV-6, decision 11).
 */
export function InvestorReportsPage() {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const confirm = useConfirm();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const canRead = usePermission('investor_report.read');
	const canCreate = usePermission('investor_report.create');
	const canPublish = usePermission('investor_report.publish');
	const [page, setPage] = useState(1);
	const [dialog, setDialog] = useState<{ report: TInvestorReport | null } | null>(null);
	const { data, isPending, isError, error } = useQuery({
		...investorReportsQueryOptions({ page, limit: PAGE_SIZE }),
		placeholderData: (previous) => previous,
		enabled: canRead,
	});
	const invalidate = () => void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
	const refresh = useMutation({
		mutationFn: (report: TInvestorReport) => updateInvestorReport(report.id, { refresh: true }),
		onSuccess: (report) => {
			toast.success(t('finance:investor.reports.refreshed', { code: report.code }));
			invalidate();
		},
		onError: (cause) => toast.error(actionError(cause)),
	});
	const publish = useMutation({
		mutationFn: (report: TInvestorReport) => publishInvestorReport(report.id),
		onSuccess: (report) => {
			toast.success(t('finance:investor.reports.published', { code: report.code }));
			invalidate();
		},
		onError: (cause) => toast.error(actionError(cause)),
	});
	const withdraw = useMutation({
		mutationFn: (report: TInvestorReport) => withdrawInvestorReport(report.id),
		onSuccess: (report) => {
			toast.success(t('finance:investor.reports.withdrawn', { code: report.code }));
			invalidate();
		},
		onError: (cause) => toast.error(actionError(cause)),
	});

	const columns = useMemo<ColumnDef<DataTableFeatures, TInvestorReport, CellData>[]>(
		() => [
			{ accessorKey: 'code', header: t('finance:common.code'), meta: { cellClassName: 'font-mono text-xs' } },
			{ accessorKey: 'periodYear', header: t('finance:investor.reports.year') },
			{
				id: 'title',
				header: t('finance:investor.reports.reportTitle'),
				meta: { cellClassName: 'max-w-72 whitespace-normal' },
				cell: ({ row }) => (
					<div className='flex flex-col'>
						<span>{row.original.title}</span>
						{row.original.missingMonths && row.original.missingMonths.length > 0 ? (
							<span className='text-destructive text-xs'>
								{t('finance:investor.reports.missingMonths', { months: row.original.missingMonths.join(', ') })}
							</span>
						) : null}
					</div>
				),
			},
			{
				id: 'revenue',
				header: t('finance:investor.reports.revenue'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.revenue),
			},
			{
				id: 'profit',
				header: () => <HintHeader label={t('finance:investor.period.profitAfterTax')} hint={t('finance:investor.reports.profitHint')} />,
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.profitAfterTax),
			},
			{
				id: 'shared',
				header: () => <HintHeader label={t('finance:investor.reports.profitShared')} hint={t('finance:investor.reports.profitSharedHint')} />,
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.profitShared),
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => (
					<span className='flex flex-col gap-0.5'>
						<StatusBadge value={row.original.status} label={labels.reportStatus(row.original.status)} hint={labels.reportStatusHint(row.original.status)} />
						{row.original.publishedAt ? (
							<span className='text-muted-foreground text-xs'>{formatDateTime(row.original.publishedAt, i18n.language)}</span>
						) : null}
					</span>
				),
			},
			{
				id: 'actions',
				header: t('finance:common.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => {
					const report = row.original;
					return (
						<RowActions
							label={t('finance:common.actions')}
							disabled={refresh.isPending || publish.isPending || withdraw.isPending}
							actions={[
								{ key: 'edit', label: t('common:action.edit'), icon: Pencil, hidden: !canCreate || report.status !== 'draft', onSelect: () => setDialog({ report }) },
								{
									key: 'refresh',
									label: t('finance:investor.reports.refresh'),
									icon: RefreshCw,
									hidden: !canCreate || report.status !== 'draft',
									onSelect: () => refresh.mutate(report),
								},
								{
									key: 'publish',
									label: t('finance:investor.reports.publish'),
									icon: Megaphone,
									hidden: !canPublish || report.status === 'published',
									onSelect: async () => {
										if (await confirm({ title: t('finance:investor.reports.publishConfirm', { title: report.title }), description: t('finance:investor.reports.publishEffect'), confirmLabel: t('finance:investor.reports.publish') })) {
											publish.mutate(report);
										}
									},
								},
								{
									key: 'withdraw',
									label: t('finance:investor.reports.withdraw'),
									icon: Undo2,
									destructive: true,
									hidden: !canPublish || report.status !== 'published',
									onSelect: async () => {
										if (
											await confirm({
												title: t('finance:investor.reports.withdrawConfirm', { title: report.title }),
												description: t('finance:investor.reports.withdrawEffect'),
												confirmLabel: t('finance:investor.reports.withdraw'),
												destructive: true,
											})
										) {
											withdraw.mutate(report);
										}
									},
								},
							]}
						/>
					);
				},
			},
		],
		[canCreate, canPublish, confirm, i18n.language, labels, publish, refresh, t, withdraw],
	);

	if (!canRead) return <EmptyState icon={FileBarChart} title={t('finance:investor.reports.title')} bordered />;
	const rows = data?.data ?? [];

	return (
		<div className='space-y-4'>
			<InvestorPageHeader
				title={t('finance:investor.reports.title')}
				description={t('finance:investor.reports.description')}
				actions={
					canCreate ? (
						<Button size='sm' onClick={() => setDialog({ report: null })}>
							<Plus className='size-4' data-icon='inline-start' />
							{t('finance:investor.reports.create')}
						</Button>
					) : null
				}
			/>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && rows.length === 0 ? (
					<EmptyState icon={FileBarChart} title={t('finance:investor.reports.empty')} description={t('finance:investor.reports.emptyHint')} />
				) : (
					<DataTable columns={columns} data={rows} loading={isPending} getRowId={(row) => row.id} />
				)}
				<PaginationControls meta={data?.meta} onPageChange={setPage} />
			</DataTableCard>
			{dialog ? <ReportDialog report={dialog.report} onClose={() => setDialog(null)} /> : null}
		</div>
	);
}

/** Create a yearly report (figures computed by the server) or edit a draft's title and summary. */
function ReportDialog({ report, onClose }: { report: TInvestorReport | null; onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const lastYear = Number(todayBusinessDate().slice(0, 4)) - 1;
	const [year, setYear] = useState(String(report?.periodYear ?? lastYear));
	const [title, setTitle] = useState(report?.title ?? '');
	const [summary, setSummary] = useState(report?.summary ?? '');
	const [touched, setTouched] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const yearNumber = Number(year);
	const errors = {
		year: report || (Number.isInteger(yearNumber) && yearNumber >= 2000 && yearNumber <= lastYear + 1) ? null : t('finance:investor.reports.yearInvalid'),
		title: title.trim() ? null : t('common:formError.required', { label: t('finance:investor.reports.reportTitle') }),
	};
	const valid = errors.year === null && errors.title === null;
	const shown = (error: string | null) => (touched ? error : null);
	const save = useMutation({
		mutationFn: () =>
			report
				? updateInvestorReport(report.id, { title: title.trim(), summary: summary.trim() || null })
				: createInvestorReport({ periodYear: yearNumber, title: title.trim(), summary: summary.trim() || null }),
		onSuccess: (saved) => {
			toast.success(t('finance:investor.reports.saved', { code: saved.code }));
			if (saved.missingMonths && saved.missingMonths.length > 0) {
				toast.error(t('finance:investor.reports.missingMonths', { months: saved.missingMonths.join(', ') }));
			}
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
			onClose();
		},
		onError: (cause) => setMessage(actionError(cause)),
	});

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					className='flex flex-col gap-4'
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						setTouched(true);
						if (valid) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{report ? t('finance:investor.reports.editTitle', { code: report.code }) : t('finance:investor.reports.create')}</DialogTitle>
						<DialogDescription>{t('finance:investor.reports.dialogDescription')}</DialogDescription>
						<RequiredLegend />
					</DialogHeader>
					<FormErrorSummary items={[]} formMessage={message} />
					<FormField id='report-year' label={t('finance:investor.reports.year')} required description={t('finance:investor.reports.yearHelp')} error={shown(errors.year)}>
						<Input id='report-year' type='number' min={2000} max={lastYear + 1} disabled={report !== null} value={year} onChange={(event) => setYear(event.target.value)} aria-invalid={Boolean(shown(errors.year)) || undefined} />
					</FormField>
					<FormField id='report-title' label={t('finance:investor.reports.reportTitle')} required error={shown(errors.title)}>
						<Input id='report-title' maxLength={200} placeholder={t('finance:investor.reports.titleExample')} value={title} onChange={(event) => setTitle(event.target.value)} aria-invalid={Boolean(shown(errors.title)) || undefined} />
					</FormField>
					<FormField id='report-summary' label={t('finance:investor.reports.summary')} optional description={t('finance:investor.reports.summaryHelp')}>
						<Textarea id='report-summary' rows={5} maxLength={5000} value={summary} onChange={(event) => setSummary(event.target.value)} />
					</FormField>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={save.isPending}>
							{save.isPending ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
