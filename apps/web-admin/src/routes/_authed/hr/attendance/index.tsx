import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CellData, ColumnDef } from '@tanstack/react-table';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Input } from '@ims-erp/ui/components/input';
import { MonthPicker } from '@ims-erp/ui/components/month-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { TimePicker } from '@ims-erp/ui/components/time-picker';
import { DataTable } from '@/components/data-table/data-table';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { AttendanceList } from '@/components/hr/attendance-list';
import { ImportDialog } from '@/components/import-dialog';
import { toast } from '@/components/toast';
import { todayBusinessDate } from '@/lib/format';
import {
	ATTENDANCE_STATUSES,
	MANUAL_ATTENDANCE_STATUSES,
	attendanceDayQueryOptions,
	attendanceMonthQueryOptions,
	importAttendance,
	saveAttendanceDay,
	type TAttendanceDayRow,
	type TAttendanceEntry,
	type TAttendanceMonthRow,
	type TAttendanceStatus,
} from '@/lib/hr-records-api';
import { usePermission } from '@/lib/use-permission';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';

/** `/hr/attendance` — the day sheet, the monthly recap and the import (M08). */
export const Route = createFileRoute('/_authed/hr/attendance/')({
	component: AttendancePage,
});

function AttendancePage() {
	const { t } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const canRecord = usePermission('attendance.record');
	const [view, setView] = useState<'day' | 'list' | 'month'>('day');
	const [date, setDate] = useState(todayBusinessDate());
	const [period, setPeriod] = useState(todayBusinessDate().slice(0, 7));
	const [importing, setImporting] = useState(false);

	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('hr:attendance.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('hr:attendance.description')}</p>
				</div>
				{canRecord && (
					<Button variant='outline' onClick={() => setImporting(true)}>
						{t('hr:attendance.import')}
					</Button>
				)}
			</div>
			<div className='flex flex-wrap items-center gap-2'>
				<div className='inline-flex rounded-md border p-0.5'>
					{(['day', 'list', 'month'] as const).map((value) => (
						<Button key={value} size='sm' variant={view === value ? 'default' : 'ghost'} onClick={() => setView(value)}>
							{t(value === 'day' ? 'hr:attendance.day' : value === 'list' ? 'hr:attendance.list' : 'hr:attendance.month')}
						</Button>
					))}
				</div>
				{view === 'day' && <DatePicker className='w-44' aria-label={t('hr:field.date')} value={date} onChange={setDate} />}
				{view === 'month' && (
					<MonthPicker
						className='w-44'
						aria-label={t('hr:attendance.period')}
						value={period}
						onChange={setPeriod}
					/>
				)}
			</div>
			{view === 'day' && <DayView date={date} canRecord={canRecord} />}
			{view === 'list' && <AttendanceList canRecord={canRecord} />}
			{view === 'month' && <MonthView period={period} />}
			<ImportDialog
				open={importing}
				onOpenChange={setImporting}
				templatePath='/human-resources/attendances/template'
				templateName='template-absensi.xlsx'
				templateLabel={t('hr:attendance.template')}
				onImport={importAttendance}
				onDone={() => void queryClient.invalidateQueries({ queryKey: ['hr', 'attendance'] })}
			/>
		</div>
	);
}

function DayView({ date, canRecord }: { date: string; canRecord: boolean }) {
	const { data, isPending, isError, error, dataUpdatedAt } = useQuery(attendanceDayQueryOptions(date));
	if (isPending) return <PageSkeleton cards={1} />;
	if (isError) return <ErrorState error={error} bordered />;
	// Remount when the day or the server data changes, so the draft starts from it.
	return <DaySheet key={`${date}-${dataUpdatedAt}`} date={date} rows={data} canRecord={canRecord} />;
}

type TDraft = Record<string, TAttendanceEntry | undefined>;

function DaySheet({ date, rows, canRecord }: { date: string; rows: TAttendanceDayRow[]; canRecord: boolean }) {
	const { t } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const [draft, setDraft] = useState<TDraft>(() =>
		Object.fromEntries(
			rows
				.filter((row) => row.record)
				.map((row) => [
					row.employee.id,
					{ employeeId: row.employee.id, status: row.record!.status, checkIn: row.record!.checkIn, checkOut: row.record!.checkOut, notes: row.record!.notes },
				]),
		),
	);
	const [busy, setBusy] = useState(false);
	// U-10 D9: find an employee and look at office or field/freelance staff apart.
	const [query, setQuery] = useState('');
	const [group, setGroup] = useState<'all' | 'office' | 'field'>('all');
	const shown = useMemo(() => {
		const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
		return rows.filter((row) => {
			if (group === 'office' && row.siteCheckIn) return false;
			if (group === 'field' && !row.siteCheckIn) return false;
			const haystack = `${row.employee.fullName} ${row.employee.employeeCode}`.toLowerCase();
			return words.every((word) => haystack.includes(word));
		});
	}, [rows, query, group]);

	if (rows.length === 0) {
		return (
			<EmptyState title={t('hr:attendance.empty')} bordered />
		);
	}

	const change = (employeeId: string, patch: Partial<TAttendanceEntry>) =>
		setDraft((current) => {
			const base = current[employeeId] ?? { employeeId, status: 'present' as TAttendanceStatus, checkIn: null, checkOut: null, notes: null };
			return { ...current, [employeeId]: { ...base, ...patch } };
		});
	const editable = (row: TAttendanceDayRow) => canRecord && row.record?.source !== 'leave';

	const columns: ColumnDef<DataTableFeatures, TAttendanceDayRow, CellData>[] = [
		{
			id: 'employee',
			header: t('hr:field.employee'),
			cell: ({ row }) => (
				<>
					<div className='font-medium'>{row.original.employee.fullName}</div>
					<div className='text-xs text-muted-foreground'>{row.original.employee.employeeCode}</div>
					{/* U-17 (RU-12): attendance comes from site check-in; do not fill it twice. */}
					{row.original.siteCheckIn && (
						<Badge variant='outline' className='mt-1' title={t('hr:attendance.siteCheckInHint')}>
							{t('hr:attendance.siteCheckIn')}
						</Badge>
					)}
				</>
			),
		},
		{
			id: 'status',
			header: t('hr:field.status'),
			cell: ({ row }) => {
				const entry = draft[row.original.employee.id];
				const fromLeave = row.original.record?.source === 'leave';
				return fromLeave ? (
					<Badge variant='secondary'>
						{t(`hr:status.${row.original.record!.status}`)} · {t('hr:attendance.fromLeave')}
					</Badge>
				) : (
					<Select
						value={entry?.status ?? 'none'}
						disabled={!editable(row.original)}
						onValueChange={(value: string | null) => change(row.original.employee.id, { status: value as TAttendanceStatus })}
					>
						<SelectTrigger aria-label={t('hr:field.status')} className='h-8 w-full'>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='none' disabled>
								{t('hr:attendance.notRecorded')}
							</SelectItem>
							{MANUAL_ATTENDANCE_STATUSES.map((status) => (
								<SelectItem key={status} value={status}>
									{t(`hr:status.${status}`)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				);
			},
		},
		{
			id: 'checkIn',
			header: t('hr:attendance.checkIn'),
			cell: ({ row }) => {
				const entry = draft[row.original.employee.id];
				return (
					<TimePicker
						className='w-28'
						aria-label={t('hr:attendance.checkIn')}
						disabled={!editable(row.original) || !entry}
						value={entry?.checkIn ?? ''}
						onChange={(value) => change(row.original.employee.id, { checkIn: value || null })}
					/>
				);
			},
		},
		{
			id: 'checkOut',
			header: t('hr:attendance.checkOut'),
			cell: ({ row }) => {
				const entry = draft[row.original.employee.id];
				return (
					<TimePicker
						className='w-28'
						aria-label={t('hr:attendance.checkOut')}
						disabled={!editable(row.original) || !entry}
						value={entry?.checkOut ?? ''}
						onChange={(value) => change(row.original.employee.id, { checkOut: value || null })}
					/>
				);
			},
		},
		{
			id: 'notes',
			header: t('hr:field.notes'),
			cell: ({ row }) => {
				const entry = draft[row.original.employee.id];
				return (
					<Input
						className='h-8'
						aria-label={t('hr:field.notes')}
						maxLength={500}
						disabled={!editable(row.original) || !entry}
						value={entry?.notes ?? ''}
						onChange={(event) => change(row.original.employee.id, { notes: event.target.value || null })}
					/>
				);
			},
		},
	];

	const actions = (
		<>
			<Button
				variant='outline'
				onClick={() => {
					// Only the rows on screen: a filtered sheet marks just that group.
					for (const row of shown) if (editable(row) && !draft[row.employee.id]) change(row.employee.id, { status: 'present' });
				}}
			>
				{t('hr:attendance.allPresent')}
			</Button>
			<Button
				disabled={busy || Object.keys(draft).length === 0}
				onClick={async () => {
					setBusy(true);
					try {
						const entries = Object.values(draft).filter((entry): entry is TAttendanceEntry => !!entry);
						const result = await saveAttendanceDay(date, entries);
						await queryClient.invalidateQueries({ queryKey: ['hr', 'attendance'] });
						toast.success(t('hr:attendance.saved', { saved: result.saved, skipped: result.skipped }));
					} catch (cause) {
						toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
					} finally {
						setBusy(false);
					}
				}}
			>
				{t('hr:attendance.save')}
			</Button>
		</>
	);

	return (
		<>
			{/* U-10 D9: search, group filter and the save actions above the sheet. */}
			<div className='flex flex-wrap items-center gap-2'>
				<Input
					type='search'
					className='h-9 w-64'
					aria-label={t('hr:attendance.search')}
					placeholder={t('hr:attendance.search')}
					value={query}
					onChange={(event) => setQuery(event.target.value)}
				/>
				<div className='inline-flex rounded-md border p-0.5'>
					{(['all', 'office', 'field'] as const).map((value) => (
						<Button key={value} size='sm' variant={group === value ? 'default' : 'ghost'} onClick={() => setGroup(value)}>
							{t(value === 'all' ? 'hr:attendance.groupAll' : value === 'office' ? 'hr:attendance.groupOffice' : 'hr:attendance.groupField')}
						</Button>
					))}
				</div>
				{canRecord && <div className='ml-auto flex flex-wrap gap-2'>{actions}</div>}
			</div>
			<DataTable
				columns={columns}
				data={shown}
				getRowId={(row) => row.employee.id}
				empty={<EmptyState size='sm' title={t('hr:attendance.noMatch')} />}
			/>
		</>
	);
}

function MonthView({ period }: { period: string }) {
	const { t } = useTranslation(['hr', 'common']);
	const { data, isPending, isError, error } = useQuery(attendanceMonthQueryOptions(period));
	/** U-17: narrows the recap to one employee (searchable, like every HR picker). */
	const [employeeId, setEmployeeId] = useState('');
	const rows = useMemo(() => (employeeId ? (data ?? []).filter((row) => row.employee.id === employeeId) : (data ?? [])), [data, employeeId]);
	const columns = useMemo<ColumnDef<DataTableFeatures, TAttendanceMonthRow, CellData>[]>(
		() => [
			{
				id: 'employee',
				header: t('hr:field.employee'),
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.employee.fullName}</div>
						<div className='text-xs text-muted-foreground'>{row.original.employee.employeeCode}</div>
					</>
				),
			},
			...ATTENDANCE_STATUSES.map(
				(status): ColumnDef<DataTableFeatures, TAttendanceMonthRow, CellData> => ({
					id: status,
					header: t(`hr:status.${status}`),
					meta: { align: 'right', cellClassName: 'tabular-nums' },
					cell: ({ row }) => row.original.counts[status] || '—',
				}),
			),
		],
		[t],
	);
	return (
		<DataTableCard
			title={t('hr:attendance.month')}
			action={<EmployeeCombobox className='w-64' value={employeeId} allowAll={t('hr:field.employee')} onChange={setEmployeeId} />}
		>
			{isError ? (
				<ErrorState error={error} />
			) : (
				<DataTable columns={columns} data={rows} getRowId={(row) => row.employee.id} loading={isPending} sortable />
			)}
		</DataTableCard>
	);
}
