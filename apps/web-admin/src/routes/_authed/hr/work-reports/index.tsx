import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Eye } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { todayBusinessDate } from '@/lib/format';
import { workReportRecapQueryOptions, type TWorkReportRecapRow } from '@/lib/hr-records-api';

const DAY_MS = 86_400_000;
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
/** Monday of the week holding a business date. */
const weekStart = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));

/** The period presets of the one period picker (U-22, D41). */
export const PERIOD_PRESETS = ['thisWeek', 'lastWeek', 'thisMonth', 'custom'] as const;
export type TPeriodPreset = (typeof PERIOD_PRESETS)[number];

/** The `from`..`to` of a preset, ending today at the latest. */
export function presetRange(preset: Exclude<TPeriodPreset, 'custom'>, today: string): { from: string; to: string } {
	if (preset === 'thisWeek') return { from: weekStart(today), to: today };
	if (preset === 'lastWeek') {
		const monday = addDays(weekStart(today), -7);
		return { from: monday, to: addDays(monday, 6) };
	}
	return { from: `${today.slice(0, 7)}-01`, to: today };
}

/** How complete one employee's reports are in the period. */
export type TCompleteness = 'complete' | 'partial' | 'none';
export function completenessOf(row: Pick<TWorkReportRecapRow, 'filed' | 'missingDates'>): TCompleteness {
	if (row.missingDates.length === 0) return 'complete';
	return row.filed === 0 ? 'none' : 'partial';
}

const searchSchema = z.object({
	preset: z.enum(PERIOD_PRESETS).optional().catch(undefined),
	from: z.string().optional().catch(undefined),
	to: z.string().optional().catch(undefined),
	employeeId: z.string().optional().catch(undefined),
	placement: z.enum(['office', 'field']).optional().catch(undefined),
	completeness: z.enum(['complete', 'partial', 'none']).optional().catch(undefined),
});
export type TWorkReportsSearch = z.infer<typeof searchSchema>;

/**
 * `/hr/work-reports` — daily work reports, HR and owner side (B-44), redone
 * for U-22: a completeness summary that filters (complete / some missing /
 * none at all), one period picker, filters for employee, placement and
 * completeness, a compact table (filed x of y with a bar, late, missing as a
 * count, the last score) sorted with the most missing on top, and "View
 * report" opening the employee's own page (RU-17). The filters live in the
 * URL, so coming back keeps them.
 */
export const Route = createFileRoute('/_authed/hr/work-reports/')({
	validateSearch: searchSchema,
	component: WorkReportsPage,
});

function WorkReportsPage() {
	const { t } = useTranslation(['hr', 'common']);
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const today = todayBusinessDate();
	const preset = search.preset ?? 'thisWeek';
	const range = preset === 'custom' ? { from: search.from ?? weekStart(today), to: search.to ?? today } : presetRange(preset, today);
	const valid = range.from !== '' && range.to !== '' && range.from <= range.to;
	const recap = useQuery({ ...workReportRecapQueryOptions(range.from, range.to), enabled: valid });
	const set = (patch: Partial<TWorkReportsSearch>) => void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

	const all = recap.data ?? [];
	const counts = { complete: 0, partial: 0, none: 0 };
	for (const row of all) counts[completenessOf(row)] += 1;
	const rows = useMemo(
		() =>
			all
				.filter((row) => !search.employeeId || row.employeeId === search.employeeId)
				.filter((row) => !search.placement || row.placement === search.placement)
				.filter((row) => !search.completeness || completenessOf(row) === search.completeness)
				// D44: the most missing days on top.
				.sort((a, b) => b.missingDates.length - a.missingDates.length || a.fullName.localeCompare(b.fullName)),
		[all, search.employeeId, search.placement, search.completeness],
	);

	const openReport = (employeeId: string) =>
		void navigate({
			to: '/hr/work-reports/$employeeId',
			params: { employeeId },
			search: { from: range.from, to: range.to, back: JSON.stringify(search) },
		});

	const columns = useMemo<ColumnDef<DataTableFeatures, TWorkReportRecapRow, CellData>[]>(
		() => [
			{
				id: 'employee',
				header: t('hr:workReports.employee'),
				cell: ({ row }) => (
					<button type='button' className='text-left' onClick={() => openReport(row.original.employeeId)}>
						<div className='font-medium hover:underline'>{row.original.fullName}</div>
						<div className='text-muted-foreground text-xs'>
							{row.original.employeeCode} · {t(`hr:placement.${row.original.placement as 'office' | 'field'}`)}
						</div>
					</button>
				),
			},
			{
				id: 'filed',
				header: t('hr:workReports.filedOf'),
				meta: { cellClassName: 'min-w-40' },
				cell: ({ row }) => {
					const total = Math.max(row.original.workingDays, row.original.filed);
					const percent = total === 0 ? 100 : Math.round((row.original.filed / total) * 100);
					return (
						<div className='flex flex-col gap-1'>
							<span className='text-sm tabular-nums'>{t('hr:workReports.filedCount', { filed: row.original.filed, total })}</span>
							<div className='h-1.5 w-full rounded-full bg-muted' aria-hidden>
								<div className={`h-1.5 rounded-full ${percent === 100 ? 'bg-emerald-600' : 'bg-primary'}`} style={{ width: `${percent}%` }} />
							</div>
						</div>
					);
				},
			},
			{
				accessorKey: 'late',
				header: () => <span title={t('hr:workReports.lateHint')}>{t('hr:workReports.late')}</span>,
				meta: { align: 'right', cellClassName: 'tabular-nums' },
			},
			{
				id: 'missing',
				header: () => <span title={t('hr:workReports.missingHint')}>{t('hr:workReports.missing')}</span>,
				meta: { align: 'right' },
				cell: ({ row }) =>
					row.original.missingDates.length === 0 ? (
						<Badge variant='secondary'>{t('hr:workReports.complete')}</Badge>
					) : (
						<Badge variant='destructive'>{t('hr:workReports.missingDays', { count: row.original.missingDates.length })}</Badge>
					),
			},
			{
				id: 'score',
				header: t('hr:workReports.lastScore'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => (row.original.lastScore === null ? <span className='text-muted-foreground'>—</span> : `${row.original.lastScore} / 5`),
			},
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('common:action.actions')}</span>,
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('hr:workReports.viewReport')}
						actions={[{ key: 'view', label: t('hr:workReports.viewReport'), icon: Eye, onSelect: () => openReport(row.original.employeeId) }]}
					/>
				),
			},
		],
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[t, range.from, range.to, JSON.stringify(search)],
	);

	return (
		<div className='flex flex-col gap-6'>
			<div>
				<h1 className='font-semibold text-2xl tracking-tight'>{t('hr:workReports.title')}</h1>
				<p className='text-muted-foreground text-sm'>{t('hr:workReports.description')}</p>
			</div>

			{/* D40: the completeness summary, each a filter. */}
			<div className='grid gap-3 sm:grid-cols-3'>
				{(['complete', 'partial', 'none'] as const).map((key) => (
					<button
						key={key}
						type='button'
						aria-pressed={search.completeness === key}
						onClick={() => set({ completeness: search.completeness === key ? undefined : key })}
						className='rounded-lg border p-4 text-left transition-colors hover:bg-accent aria-pressed:border-primary aria-pressed:bg-accent'
					>
						<div className='text-2xl font-semibold tabular-nums'>{counts[key]}</div>
						<div className='text-sm text-muted-foreground'>{t(`hr:workReports.summary.${key}`)}</div>
					</button>
				))}
			</div>

			<div className='flex flex-wrap items-end gap-3'>
				<Select value={preset} onValueChange={(value: string | null) => set({ preset: (value ?? 'thisWeek') as TPeriodPreset, from: undefined, to: undefined })}>
					<SelectTrigger className='w-44' aria-label={t('hr:workReports.periodType')}>
						<SelectValue>{(value: string) => t(`hr:workReports.preset.${value as TPeriodPreset}`)}</SelectValue>
					</SelectTrigger>
					<SelectContent>
						{PERIOD_PRESETS.map((preset) => (
							<SelectItem key={preset} value={preset}>
								{t(`hr:workReports.preset.${preset}`)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				{preset === 'custom' && (
					<>
						<DatePicker className='w-44' aria-label={t('hr:workReports.from')} value={range.from} onChange={(value) => set({ from: value })} />
						<DatePicker className='w-44' aria-label={t('hr:workReports.to')} min={range.from} value={range.to} onChange={(value) => set({ to: value })} />
					</>
				)}
				<EmployeeCombobox className='w-64' value={search.employeeId ?? ''} allowAll={t('hr:field.employee')} onChange={(value) => set({ employeeId: value || undefined })} />
				<Select value={search.placement ?? 'all'} onValueChange={(value: string | null) => set({ placement: value === 'office' || value === 'field' ? value : undefined })}>
					<SelectTrigger className='w-40' aria-label={t('hr:workReports.placement')}>
						<SelectValue>{(value: string) => (value === 'all' ? t('hr:workReports.allPlacements') : t(`hr:placement.${value as 'office'}`))}</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='all'>{t('hr:workReports.allPlacements')}</SelectItem>
						<SelectItem value='office'>{t('hr:placement.office')}</SelectItem>
						<SelectItem value='field'>{t('hr:placement.field')}</SelectItem>
					</SelectContent>
				</Select>
				{(search.employeeId || search.placement || search.completeness) && (
					<Button variant='ghost' size='sm' onClick={() => set({ employeeId: undefined, placement: undefined, completeness: undefined })}>
						{t('hr:workReports.resetFilters')}
					</Button>
				)}
			</div>

			<DataTableCard>
				{!valid ? (
					<EmptyState title={t('hr:siteVisits.badRange')} size='sm' />
				) : recap.isError ? (
					<ErrorState error={recap.error} />
				) : (
					<DataTable
						columns={columns}
						data={rows}
						getRowId={(row) => row.employeeId}
						loading={recap.isPending}
						empty={<EmptyState title={all.length === 0 ? t('hr:workReports.empty') : t('hr:workReports.noMatch')} size='sm' />}
					/>
				)}
			</DataTableCard>
		</div>
	);
}
