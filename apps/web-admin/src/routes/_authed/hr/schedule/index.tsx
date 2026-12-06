import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@ims-erp/ui/components/input-group';
import { Switch } from '@ims-erp/ui/components/switch';
import { TimePicker } from '@ims-erp/ui/components/time-picker';
import { useConfirm } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { EmployeeMultiCombobox, matchesEmployee } from '@/components/hr/employee-combobox';
import { toast } from '@/components/toast';
import { todayBusinessDate } from '@/lib/format';
import {
	bulkDeleteSchedules,
	createSchedule,
	fillSchedule,
	removeSchedule,
	scheduleWeekQueryOptions,
	type TPersonRef,
	type TScheduleCell,
	type TScheduleWeek,
	type TShift,
	updateSchedule,
} from '@/lib/hr-records-api';
import { usePermission } from '@/lib/use-permission';

/**
 * `/hr/schedule` — the weekly work schedule grid (ERP-0118).
 *
 * @remarks
 * U-16: a search box over the grid; a checkbox per employee row (and "select
 * all") feeds "Delete schedules" (a date range, default the week shown, with a
 * count of the cells that will go and a confirmation, RU-10) and preselects
 * the employees of "Fill from pattern", whose employee picker is searchable
 * and takes several employees. The shift label is explained (RU-11) and the
 * dialogs are wider.
 */
export const Route = createFileRoute('/_authed/hr/schedule/')({
	component: SchedulePage,
});

const DAY_MS = 86_400_000;
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
/** Monday of the week holding `date` (business dates, Monday first). */
const mondayOf = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));

/** The default fill pattern (grill-me Q9): Mon-Sat 08:00-17:00, Sunday off. */
const DEFAULT_PATTERN: TShift[] = [0, 1, 2, 3, 4, 5, 6].map((index) =>
	index === 6
		? { isDayOff: true, shiftStart: null, shiftEnd: null, shiftLabel: null }
		: { isDayOff: false, shiftStart: '08:00', shiftEnd: '17:00', shiftLabel: null },
);

function dayHeading(date: string, language: string, options: Intl.DateTimeFormatOptions) {
	return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'id-ID', { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

/** The rows whose employee matches the search (name or code, every word). */
export function filterScheduleRows<T extends { employee: TPersonRef }>(rows: readonly T[], search: string): T[] {
	const query = search.trim();
	return query ? rows.filter((row) => matchesEmployee(row.employee, query)) : [...rows];
}

/** What a cell opens: an existing shift, or an empty (employee, date). */
type TEditing = { employee: TPersonRef; date: string; cell: TScheduleCell | null };
type TRow = TScheduleWeek['rows'][number];

function SchedulePage() {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const canCreate = usePermission('schedule.create');
	const canUpdate = usePermission('schedule.update');
	const canDelete = usePermission('schedule.delete');
	const [start, setStart] = useState(() => mondayOf(todayBusinessDate()));
	const { data, isPending, isError, error } = useQuery(scheduleWeekQueryOptions(start));
	const [editing, setEditing] = useState<TEditing | null>(null);
	const [filling, setFilling] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [search, setSearch] = useState('');
	/** Employee ids ticked in the grid; kept across weeks. */
	const [selected, setSelected] = useState<string[]>([]);
	const today = todayBusinessDate();
	const selectable = canCreate || canDelete;

	const rows = useMemo(() => filterScheduleRows(data?.rows ?? [], search), [data?.rows, search]);
	const shownIds = rows.map((row) => row.employee.id);
	const allShownSelected = shownIds.length > 0 && shownIds.every((id) => selected.includes(id));
	const someShownSelected = shownIds.some((id) => selected.includes(id));

	const editable = (cell: TScheduleCell | null) => (cell ? canUpdate || canDelete : canCreate);
	const toggle = (id: string, checked: boolean) => setSelected((current) => (checked ? [...new Set([...current, id])] : current.filter((item) => item !== id)));

	const columns = useMemo<ColumnDef<DataTableFeatures, TRow, CellData>[]>(
		() => [
			...(selectable
				? [
						{
							id: 'select',
							header: () => (
								<Checkbox
									aria-label={t('hr:schedule.selectAll')}
									checked={allShownSelected}
									indeterminate={!allShownSelected && someShownSelected}
									onCheckedChange={(checked) =>
										setSelected((current) =>
											checked === true ? [...new Set([...current, ...shownIds])] : current.filter((id) => !shownIds.includes(id)),
										)
									}
								/>
							),
							meta: { headClassName: 'w-10' },
							cell: ({ row }) => (
								<Checkbox
									aria-label={t('hr:schedule.selectRow', { name: row.original.employee.fullName })}
									checked={selected.includes(row.original.employee.id)}
									onCheckedChange={(checked) => toggle(row.original.employee.id, checked === true)}
								/>
							),
						} satisfies ColumnDef<DataTableFeatures, TRow, CellData>,
					]
				: []),
			{
				id: 'employee',
				header: t('hr:field.employee'),
				meta: { headClassName: 'min-w-48' },
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.employee.fullName}</div>
						<div className='text-xs text-muted-foreground'>{row.original.employee.employeeCode}</div>
					</>
				),
			},
			...(data?.dates ?? []).map(
				(date): ColumnDef<DataTableFeatures, TRow, CellData> => ({
					id: `date-${date}`,
					header: () => (
						<span className={date === today ? 'text-primary' : undefined}>
							{dayHeading(date, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })}
						</span>
					),
					meta: { headClassName: 'min-w-28' },
					cell: ({ row }) => {
						const cell = row.original.cells[date] ?? null;
						const label = !cell ? '—' : cell.isDayOff ? t('hr:schedule.dayOff') : `${cell.shiftStart}–${cell.shiftEnd}`;
						return (
							<Button
								variant={cell ? (cell.isDayOff ? 'secondary' : 'outline') : 'ghost'}
								size='sm'
								className='h-auto w-full flex-col items-start gap-0 px-2 py-1 text-left tabular-nums'
								disabled={!editable(cell)}
								aria-label={`${row.original.employee.fullName} ${date}`}
								onClick={() => setEditing({ employee: row.original.employee, date, cell })}
							>
								<span>{label}</span>
								{cell?.shiftLabel && <span className='text-xs text-muted-foreground'>{cell.shiftLabel}</span>}
							</Button>
						);
					},
				}),
			),
		],
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[data?.dates, i18n.language, t, today, canCreate, canUpdate, canDelete, selected, allShownSelected, someShownSelected, shownIds.join(',')],
	);

	return (
		<div className='flex flex-col gap-6 p-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('hr:schedule.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('hr:schedule.description')}</p>
				</div>
				<div className='flex flex-wrap gap-2'>
					{canDelete && (
						<Button variant='outline' disabled={selected.length === 0} title={selected.length === 0 ? t('hr:schedule.bulkDeleteNeedsSelection') : undefined} onClick={() => setDeleting(true)}>
							<Trash2 className='size-4' data-icon='inline-start' />
							{selected.length > 0 ? t('hr:schedule.bulkDeleteCount', { count: selected.length }) : t('hr:schedule.bulkDelete')}
						</Button>
					)}
					{canCreate && (
						<Button variant='outline' onClick={() => setFilling(true)}>
							{t('hr:schedule.fill')}
						</Button>
					)}
				</div>
			</div>
			<div className='flex flex-wrap items-center gap-2'>
				<Button variant='outline' size='icon' aria-label={t('hr:schedule.previousWeek')} onClick={() => setStart(addDays(start, -7))}>
					<ChevronLeft className='size-4' />
				</Button>
				<DatePicker className='w-44' aria-label={t('hr:schedule.week')} value={start} onChange={(value) => value && setStart(mondayOf(value))} />
				<Button variant='outline' size='icon' aria-label={t('hr:schedule.nextWeek')} onClick={() => setStart(addDays(start, 7))}>
					<ChevronRight className='size-4' />
				</Button>
				<Button variant='ghost' size='sm' onClick={() => setStart(mondayOf(today))}>
					{t('hr:schedule.thisWeek')}
				</Button>
				<InputGroup className='ml-auto w-64'>
					<InputGroupAddon>
						<Search className='size-4' />
					</InputGroupAddon>
					<InputGroupInput type='search' aria-label={t('hr:schedule.search')} placeholder={t('hr:schedule.search')} value={search} onChange={(event) => setSearch(event.target.value)} />
				</InputGroup>
			</div>
			{selected.length > 0 && (
				<p className='-mt-3 text-sm text-muted-foreground'>
					{t('hr:schedule.selectedCount', { count: selected.length })}{' '}
					<Button variant='link' size='sm' className='h-auto p-0' onClick={() => setSelected([])}>
						{t('hr:schedule.clearSelection')}
					</Button>
				</p>
			)}
			{isError ? (
				<ErrorState error={error} bordered />
			) : (
				<div className='overflow-x-auto'>
					<DataTable
						columns={columns}
						data={rows}
						getRowId={(row) => row.employee.id}
						loading={isPending}
						bordered
						empty={<EmptyState title={search.trim() ? t('hr:schedule.noMatch') : t('hr:schedule.empty')} size='sm' />}
					/>
				</div>
			)}
			{editing && (
				<CellDialog
					key={`${editing.employee.id}-${editing.date}`}
					editing={editing}
					canSave={editing.cell ? canUpdate : canCreate}
					canDelete={canDelete}
					onClose={() => setEditing(null)}
				/>
			)}
			{filling && <FillDialog start={start} employeeIds={selected} onClose={() => setFilling(false)} />}
			{deleting && (
				<BulkDeleteDialog
					start={start}
					employees={(data?.rows ?? []).map((row) => row.employee).filter((employee) => selected.includes(employee.id))}
					employeeIds={selected}
					onClose={(done) => {
						setDeleting(false);
						if (done) setSelected([]);
					}}
				/>
			)}
		</div>
	);
}

/** Shift fields shared by the cell dialog and every pattern row. */
function ShiftFields({ id, value, onChange }: { id: string; value: TShift; onChange: (next: TShift) => void }) {
	const { t } = useTranslation('hr');
	return (
		<div className='grid grid-cols-[auto_1fr_1fr] items-center gap-2 sm:grid-cols-[7rem_1fr_1fr_1.3fr]'>
			<label className='flex items-center gap-2 text-sm' htmlFor={`${id}-off`}>
				<Switch
					id={`${id}-off`}
					checked={value.isDayOff}
					onCheckedChange={(checked: boolean) =>
						onChange(
							checked
								? { ...value, isDayOff: true, shiftStart: null, shiftEnd: null }
								: { ...value, isDayOff: false, shiftStart: '08:00', shiftEnd: '17:00' },
						)
					}
				/>
				{t('schedule.dayOff')}
			</label>
			<TimePicker aria-label={t('schedule.start')} disabled={value.isDayOff} value={value.shiftStart ?? ''} onChange={(next) => onChange({ ...value, shiftStart: next || null })} />
			<TimePicker aria-label={t('schedule.end')} disabled={value.isDayOff} value={value.shiftEnd ?? ''} onChange={(next) => onChange({ ...value, shiftEnd: next || null })} />
			<Input
				className='col-span-3 sm:col-span-1'
				aria-label={t('schedule.label')}
				placeholder={t('schedule.labelPlaceholder')}
				maxLength={100}
				value={value.shiftLabel ?? ''}
				onChange={(event) => onChange({ ...value, shiftLabel: event.target.value || null })}
			/>
		</div>
	);
}

const complete = (shift: TShift) => shift.isDayOff || (!!shift.shiftStart && !!shift.shiftEnd);

function CellDialog({ editing, canSave, canDelete, onClose }: { editing: TEditing; canSave: boolean; canDelete: boolean; onClose: () => void }) {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const { cell } = editing;
	const [shift, setShift] = useState<TShift>(
		cell ? { isDayOff: cell.isDayOff, shiftStart: cell.shiftStart, shiftEnd: cell.shiftEnd, shiftLabel: cell.shiftLabel } : DEFAULT_PATTERN[0]!,
	);
	const [busy, setBusy] = useState(false);

	const run = async (work: () => Promise<unknown>, done: string) => {
		setBusy(true);
		try {
			await work();
			await queryClient.invalidateQueries({ queryKey: ['hr', 'schedule'] });
			toast.success(done);
			onClose();
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};

	const input = { ...shift, employeeId: editing.employee.id, workDate: editing.date };

	return (
		<Dialog open onOpenChange={(next) => !next && onClose()}>
			{/* U-16 (D18): room for the switch, two times and the label on one line. */}
			<DialogContent className='sm:max-w-xl'>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						void run(() => (cell ? updateSchedule(cell.id, input) : createSchedule(input)), cell ? t('hr:schedule.updated') : t('hr:schedule.created'));
					}}
				>
					<DialogHeader>
						<DialogTitle>{cell ? t('hr:schedule.edit') : t('hr:schedule.new')}</DialogTitle>
					</DialogHeader>
					<FieldGroup className='py-4'>
						<p className='text-sm'>
							<span className='font-medium'>{editing.employee.fullName}</span> ·{' '}
							{dayHeading(editing.date, i18n.language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
						</p>
						<Field>
							<FieldLabel htmlFor='cell'>{t('hr:schedule.shift')}</FieldLabel>
							<ShiftFields id='cell' value={shift} onChange={setShift} />
							<FieldDescription>{t('hr:schedule.labelHint')}</FieldDescription>
							<FieldDescription>{t('hr:schedule.overnightHint')}</FieldDescription>
						</Field>
					</FieldGroup>
					<DialogFooter>
						{cell && canDelete && (
							<Button
								type='button'
								variant='destructive'
								className='sm:mr-auto'
								disabled={busy}
								onClick={async () => {
									if (await confirm({ title: t('hr:schedule.deleteConfirm'), destructive: true })) {
										void run(() => removeSchedule(cell.id), t('hr:schedule.deleted'));
									}
								}}
							>
								{t('hr:schedule.delete')}
							</Button>
						)}
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						{canSave && (
							<Button type='submit' disabled={busy || !complete(shift)}>
								{t('common:action.save')}
							</Button>
						)}
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function FillDialog({ start, employeeIds: preset, onClose }: { start: string; employeeIds: readonly string[]; onClose: () => void }) {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const [from, setFrom] = useState(start);
	const [to, setTo] = useState(addDays(start, 6));
	const [employeeIds, setEmployeeIds] = useState<string[]>([...preset]);
	const [pattern, setPattern] = useState<TShift[]>(DEFAULT_PATTERN);
	const [busy, setBusy] = useState(false);
	// Weekday names from a known Monday (2026-11-23), Monday first.
	const weekdays = [0, 1, 2, 3, 4, 5, 6].map((index) => dayHeading(addDays('2026-11-23', index), i18n.language, { weekday: 'long' }));

	return (
		<Dialog open onOpenChange={(next) => !next && onClose()}>
			{/* U-16 (D18): the weekly pattern as a seven-row table. */}
			<DialogContent className='sm:max-w-3xl'>
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						setBusy(true);
						try {
							const result = await fillSchedule({ from, to, employeeIds: employeeIds.length > 0 ? employeeIds : undefined, pattern });
							await queryClient.invalidateQueries({ queryKey: ['hr', 'schedule'] });
							toast.success(t('hr:schedule.filled', { created: result.created, skipped: result.skipped }));
							onClose();
						} catch (cause) {
							toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
						} finally {
							setBusy(false);
						}
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('hr:schedule.fill')}</DialogTitle>
					</DialogHeader>
					<FieldGroup className='py-4'>
						<div className='grid gap-4 sm:grid-cols-2'>
							<Field>
								<FieldLabel htmlFor='fill-from'>{t('hr:schedule.from')}</FieldLabel>
								<DatePicker id='fill-from' required value={from} onChange={setFrom} />
							</Field>
							<Field>
								<FieldLabel htmlFor='fill-to'>{t('hr:schedule.to')}</FieldLabel>
								<DatePicker id='fill-to' required min={from} value={to} onChange={setTo} />
							</Field>
						</div>
						<Field>
							<FieldLabel htmlFor='fill-employee'>{t('hr:schedule.employees')}</FieldLabel>
							<EmployeeMultiCombobox id='fill-employee' value={employeeIds} onChange={setEmployeeIds} placeholder={t('hr:schedule.allEmployees')} />
							<FieldDescription>{t('hr:schedule.employeesHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel>{t('hr:schedule.pattern')}</FieldLabel>
							<div className='rounded-md border'>
								<div className='hidden grid-cols-[7rem_7rem_1fr_1fr_1.3fr] gap-2 border-b bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground sm:grid'>
									<span>{t('hr:schedule.day')}</span>
									<span>{t('hr:schedule.dayOff')}</span>
									<span>{t('hr:schedule.start')}</span>
									<span>{t('hr:schedule.end')}</span>
									<span>{t('hr:schedule.label')}</span>
								</div>
								{pattern.map((shift, index) => (
									<div key={weekdays[index]} className='grid gap-1 border-b px-3 py-2 last:border-b-0 sm:grid-cols-[7rem_1fr] sm:items-center sm:gap-2'>
										<span className='text-sm font-medium'>{weekdays[index]}</span>
										<ShiftFields
											id={`pattern-${index}`}
											value={shift}
											onChange={(next) => setPattern((current) => current.map((item, position) => (position === index ? next : item)))}
										/>
									</div>
								))}
							</div>
							<FieldDescription>{t('hr:schedule.labelHint')}</FieldDescription>
							<FieldDescription>{t('hr:schedule.fillHint')}</FieldDescription>
						</Field>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={busy || !from || !to || to < from || !pattern.every(complete)}>
							{t('hr:schedule.fillSubmit')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

/**
 * "Delete schedules" (U-16, RU-10): the ticked employees over a date range,
 * default the week shown. The count of cells that will go is asked from the
 * server (`dryRun`) whenever the range changes, then confirmed.
 */
function BulkDeleteDialog({
	start,
	employees,
	employeeIds,
	onClose,
}: {
	start: string;
	/** The ticked employees visible in the current week (for their names). */
	employees: TPersonRef[];
	employeeIds: string[];
	onClose: (done: boolean) => void;
}) {
	const { t } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const [from, setFrom] = useState(start);
	const [to, setTo] = useState(addDays(start, 6));
	const [preview, setPreview] = useState<number | null>(null);
	const [previewError, setPreviewError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const valid = Boolean(from && to && to >= from);

	useEffect(() => {
		if (!valid) return;
		let cancelled = false;
		bulkDeleteSchedules({ employeeIds, from, to, dryRun: true })
			.then((result) => {
				if (cancelled) return;
				setPreview(result.removed);
				setPreviewError(null);
			})
			.catch((cause: unknown) => {
				if (cancelled) return;
				setPreview(null);
				setPreviewError(cause instanceof Error ? cause.message : t('common:error.failed'));
			});
		return () => {
			cancelled = true;
		};
	}, [employeeIds, from, to, valid, t]);

	const names = employees.map((employee) => employee.fullName);
	const others = employeeIds.length - names.length;

	return (
		<Dialog open onOpenChange={(next) => !next && onClose(false)}>
			<DialogContent className='sm:max-w-lg'>
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						if (!valid || !preview) return;
						if (!(await confirm({ title: t('hr:schedule.bulkDeleteConfirm', { count: preview }), destructive: true, confirmLabel: t('hr:schedule.bulkDelete') }))) return;
						setBusy(true);
						try {
							const result = await bulkDeleteSchedules({ employeeIds, from, to });
							await queryClient.invalidateQueries({ queryKey: ['hr', 'schedule'] });
							toast.success(t('hr:schedule.bulkDeleted', { count: result.removed }));
							onClose(true);
						} catch (cause) {
							toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
						} finally {
							setBusy(false);
						}
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('hr:schedule.bulkDelete')}</DialogTitle>
					</DialogHeader>
					<FieldGroup className='py-4'>
						<p className='text-sm'>
							{t('hr:schedule.bulkDeleteFor', { count: employeeIds.length })}{' '}
							<span className='font-medium'>
								{names.join(', ')}
								{others > 0 ? ` ${t('hr:schedule.andOthers', { count: others })}` : ''}
							</span>
						</p>
						<div className='grid gap-4 sm:grid-cols-2'>
							<Field>
								<FieldLabel htmlFor='bulk-from'>{t('hr:schedule.from')}</FieldLabel>
								<DatePicker id='bulk-from' required value={from} onChange={setFrom} />
							</Field>
							<Field>
								<FieldLabel htmlFor='bulk-to'>{t('hr:schedule.to')}</FieldLabel>
								<DatePicker id='bulk-to' required min={from} value={to} onChange={setTo} />
							</Field>
						</div>
						<p role='status' aria-live='polite' className={previewError ? 'text-sm text-destructive' : 'text-sm'}>
							{previewError ?? (preview === null ? t('hr:schedule.bulkDeleteCounting') : t('hr:schedule.bulkDeletePreview', { count: preview }))}
						</p>
						<FieldDescription>{t('hr:schedule.bulkDeleteHint')}</FieldDescription>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={() => onClose(false)}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' variant='destructive' disabled={busy || !valid || !preview}>
							<Trash2 className='size-4' data-icon='inline-start' />
							{t('hr:schedule.bulkDelete')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
