import { MoneyInput } from '@/components/money-input';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Download, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { downloadFile } from '@/lib/download';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel } from '@/components/form/field-label';
import { Input } from '@ims-erp/ui/components/input';
import { MonthPicker } from '@ims-erp/ui/components/month-picker';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { ImportDialog } from '@/components/import-dialog';
import { toast } from '@/components/toast';
import { useConfirm } from '@/components/confirm-dialog';
import { formatIdr, minorToRupiah, rupiahToMinor, todayBusinessDate } from '@/lib/format';
import {
	applySalaryAttendance,
	approveSalary,
	attendanceDeductions,
	recalculateSalary,
	generateSalary,
	importSalary,
	downloadPayslipZip,
	payslipDownloadUrl,
	regeneratePayslip,
	removeSalary,
	salaryQueryOptions,
	saveSalary,
	type TSalaryRow,
} from '@/lib/hr-records-api';
import { usePermission } from '@/lib/use-permission';
import { EmptyState, ErrorState } from '@/components/empty-state';

/** `/hr/payroll` — monthly salary summaries, approved by the owner (M08). */
export const Route = createFileRoute('/_authed/hr/payroll/')({
	component: SalaryPage,
});

const AMOUNT_FIELDS = ['baseSalary', 'allowances', 'overtimePay', 'bonus', 'deductions'] as const;
type TAmountField = (typeof AMOUNT_FIELDS)[number];
/** Columns of the table: the editable amounts, the statutory deductions (ERP-0138), net pay. */
const SHOWN_FIELDS = [...AMOUNT_FIELDS, 'pph21Amount', 'bpjsEmployeeAmount', 'netPay'] as const;
type TShownField = (typeof SHOWN_FIELDS)[number];
const AMOUNT_LABEL: Record<
	TShownField,
	'salary.base' | 'salary.allowances' | 'salary.overtime' | 'salary.bonus' | 'salary.deductions' | 'salary.pph21' | 'salary.bpjs' | 'salary.net'
> = {
	baseSalary: 'salary.base',
	allowances: 'salary.allowances',
	overtimePay: 'salary.overtime',
	bonus: 'salary.bonus',
	deductions: 'salary.deductions',
	pph21Amount: 'salary.pph21',
	bpjsEmployeeAmount: 'salary.bpjs',
	netPay: 'salary.net',
};

/** B-39 (PG-3, PG-5): the attendance deductions HR may correct before approval. */
const ATTENDANCE_FIELDS = ['absenceDeduction', 'unpaidLeaveDeduction', 'lateDeduction', 'prorateDeduction'] as const;
type TAttendanceField = (typeof ATTENDANCE_FIELDS)[number];
const ATTENDANCE_LABEL: Record<TAttendanceField, 'salary.absenceDeduction' | 'salary.unpaidLeaveDeduction' | 'salary.lateDeduction' | 'salary.prorateDeduction'> = {
	absenceDeduction: 'salary.absenceDeduction',
	unpaidLeaveDeduction: 'salary.unpaidLeaveDeduction',
	lateDeduction: 'salary.lateDeduction',
	prorateDeduction: 'salary.prorateDeduction',
};

type TEditing = { row: TSalaryRow | null };

function SalaryPage() {
	const { t } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const canEdit = usePermission('payroll.update');
	const canCreate = usePermission('payroll.create');
	const canApprove = usePermission('payroll.approve');
	const canCalculate = usePermission('payroll.calculate');
	const canExport = usePermission('payroll.export');
	const [period, setPeriod] = useState(todayBusinessDate().slice(0, 7));
	const { data, isPending, isError, error } = useQuery(salaryQueryOptions(period));
	const [editing, setEditing] = useState<TEditing | null>(null);
	const [importing, setImporting] = useState(false);
	const [approving, setApproving] = useState(false);
	const [busy, setBusy] = useState(false);
	const confirm = useConfirm();

	const run = async (work: () => Promise<unknown>, done: string) => {
		setBusy(true);
		try {
			await work();
			await queryClient.invalidateQueries({ queryKey: ['hr', 'salary'] });
			toast.success(done);
			return true;
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
			return false;
		} finally {
			setBusy(false);
		}
	};
	const locked = data?.state === 'approved';

	const columns = useMemo<ColumnDef<DataTableFeatures, TSalaryRow, CellData>[]>(
		() => [
			{
				id: 'employee',
				header: t('hr:field.employee'),
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.employeeName}</div>
						{row.original.workingDays > 0 && (
							<div className='text-xs text-muted-foreground'>
								{t('hr:salary.attendanceSummary', {
									working: row.original.workingDays,
									absent: row.original.absentDays,
									late: row.original.lateCount,
									field: row.original.fieldDays,
								})}
								{row.original.unpaidLeaveDays > 0 && ` · ${t('hr:salary.unpaidLeaveDays', { days: row.original.unpaidLeaveDays })}`}
							</div>
						)}
						{row.original.overtimeHours > 0 && (
							<div className='text-xs text-muted-foreground'>{t('hr:salary.overtimeHours', { hours: row.original.overtimeHours })}</div>
						)}
						{row.original.notes && <div className='max-w-56 truncate text-xs text-muted-foreground'>{row.original.notes}</div>}
					</>
				),
			},
			...SHOWN_FIELDS.map(
				(field): ColumnDef<DataTableFeatures, TSalaryRow, CellData> => ({
					id: field,
					header: t(`hr:${AMOUNT_LABEL[field]}`),
					meta: { align: 'right', cellClassName: `whitespace-nowrap tabular-nums ${field === 'netPay' ? 'font-medium' : ''}` },
					cell: ({ row }) => (
						<>
							{formatIdr(row.original[field])}
							{field === 'deductions' &&
								ATTENDANCE_FIELDS.filter((part) => row.original[part] > 0).map((part) => (
									<div key={part} className='text-xs font-normal text-muted-foreground'>
										{t(`hr:${ATTENDANCE_LABEL[part]}`)} {formatIdr(row.original[part])}
									</div>
								))}
						</>
					),
				}),
			),
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right', cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => (
					<RowActions
						label={t('common:action.actions')}
						disabled={busy}
						actions={[
							{
								key: 'download',
								label: t('hr:payslip.download'),
								icon: Download,
								hidden: row.original.status !== 'approved',
								onSelect: async () => {
									try {
										const { url } = await payslipDownloadUrl(row.original.id);
										window.open(url, '_blank', 'noopener');
									} catch (cause) {
										toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
									}
								},
							},
							{
								key: 'regenerate',
								label: t('hr:payslip.regenerate'),
								icon: RefreshCw,
								hidden: !(canEdit && row.original.status === 'approved'),
								onSelect: () => void run(() => regeneratePayslip(row.original.id), t('hr:payslip.queued')),
							},
							{
								key: 'edit',
								label: t('hr:salary.edit'),
								icon: Pencil,
								hidden: !(canEdit && row.original.status === 'draft'),
								onSelect: () => setEditing({ row: row.original }),
							},
							{
								key: 'remove',
								label: t('hr:salary.remove'),
								icon: Trash2,
								destructive: true,
								hidden: !(canEdit && row.original.status === 'draft'),
								onSelect: () => void run(() => removeSalary(row.original.id), t('hr:salary.removed')),
							},
						]}
					/>
				),
			},
		],
		[busy, canEdit, run, t],
	);

	return (
		<div className='flex flex-col gap-6 p-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('hr:salary.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('hr:salary.description')}</p>
				</div>
				<div className='flex flex-wrap gap-2'>
					{canCreate && !locked && (
						<>
							<Button variant='outline' disabled={busy} onClick={() => void run(() => generateSalary(period), t('hr:salary.generated'))}>
								{t('hr:salary.generate')}
							</Button>
							<Button variant='outline' onClick={() => setImporting(true)}>
								{t('hr:salary.import')}
							</Button>
						</>
					)}
					{canCalculate && data?.state === 'draft' && (
						<Button variant='outline' disabled={busy} onClick={() => void run(() => recalculateSalary(period), t('hr:salary.recalculated'))}>
							{t('hr:salary.recalculate')}
						</Button>
					)}
					{canCalculate && data?.state === 'draft' && (
						<Button
							variant='outline'
							disabled={busy}
							title={t('hr:salary.applyAttendanceHint')}
							onClick={async () => {
								if (await confirm({ title: t('hr:salary.applyAttendance'), description: t('hr:salary.applyAttendanceConfirm') })) {
									void run(() => applySalaryAttendance(period), t('hr:salary.attendanceApplied'));
								}
							}}
						>
							{t('hr:salary.applyAttendance')}
						</Button>
					)}
					{canExport && locked && (
						<Button
							variant='outline'
							disabled={busy}
							onClick={() =>
								void downloadFile(`/human-resources/salary-records/bp21.xml?period=${period}`, `coretax-bp21-${period}.xml`).catch((cause: Error) =>
									toast.error(cause.message),
								)
							}
						>
							{t('hr:salary.bp21')}
						</Button>
					)}
					{canEdit && !locked && (
						<Button onClick={() => setEditing({ row: null })}>
							<Plus data-icon='inline-start' />
							{t('hr:salary.add')}
						</Button>
					)}
					{locked && (
						<Button
							variant='outline'
							disabled={busy}
							onClick={async () => {
								try {
									await downloadPayslipZip(period);
								} catch (cause) {
									toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
								}
							}}
						>
							{t('hr:payslip.downloadAll')}
						</Button>
					)}
					{canApprove && data?.state === 'draft' && (
						<Button variant='secondary' onClick={() => setApproving(true)}>
							{t('hr:salary.approve')}
						</Button>
					)}
				</div>
			</div>
			<div className='flex flex-wrap items-center gap-3'>
				<MonthPicker
					className='w-44'
					aria-label={t('hr:salary.period')}
					value={period}
					onChange={setPeriod}
				/>
				{data && <Badge variant={locked ? 'default' : 'outline'}>{t(`hr:salary.state.${data.state}`)}</Badge>}
			</div>
			{isError ? (
				<ErrorState error={error} bordered />
			) : (
				<DataTableCard>
					<DataTable
						columns={columns}
						data={data?.rows ?? []}
						getRowId={(row) => row.id}
						loading={isPending}
						empty={<EmptyState title={t('hr:salary.empty')} />}
					/>
					{data && data.rows.length > 0 ? (
						<div className='flex flex-wrap justify-end gap-6 border-t px-4 pt-3 pb-1 text-sm'>
							{SHOWN_FIELDS.map((field) => (
								<span key={field} className='tabular-nums'>
									<span className='text-muted-foreground'>{t(`hr:${AMOUNT_LABEL[field]}`)}: </span>
									<span className='font-medium'>{formatIdr(data.totals[field])}</span>
								</span>
							))}
						</div>
					) : null}
				</DataTableCard>
			)}

			{editing && (
				<SalaryRowDialog
					period={period}
					row={editing.row}
					onClose={() => setEditing(null)}
					onSave={async (input) => {
						if (await run(() => saveSalary(input), t('hr:salary.saved'))) setEditing(null);
					}}
					busy={busy}
				/>
			)}
			<ImportDialog
				open={importing}
				onOpenChange={setImporting}
				templatePath='/human-resources/salary-records/template'
				templateName='template-gaji.xlsx'
				templateLabel={t('hr:salary.template')}
				onImport={(file) => importSalary(period, file)}
				onDone={() => void queryClient.invalidateQueries({ queryKey: ['hr', 'salary'] })}
			/>
			<Dialog open={approving} onOpenChange={setApproving}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{t('hr:salary.approve')}</DialogTitle>
						<DialogDescription>{t('hr:salary.approveHint')}</DialogDescription>
					</DialogHeader>
					{data && <p className='py-2 text-sm'>{t('hr:salary.total')}: {formatIdr(data.totals.netPay)}</p>}
					<DialogFooter>
						<Button variant='outline' onClick={() => setApproving(false)}>
							{t('common:action.cancel')}
						</Button>
						<Button
							disabled={busy}
							onClick={async () => {
								if (await run(() => approveSalary(period), t('hr:salary.approved'))) setApproving(false);
							}}
						>
							{t('hr:salary.approve')}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}

function SalaryRowDialog({
	period,
	row,
	onClose,
	onSave,
	busy,
}: {
	period: string;
	row: TSalaryRow | null;
	onClose: () => void;
	onSave: (input: Parameters<typeof saveSalary>[0]) => Promise<void>;
	busy: boolean;
}) {
	const { t } = useTranslation(['hr', 'common']);
	const [employeeId, setEmployeeId] = useState(row?.employeeId ?? '');
	const [amounts, setAmounts] = useState<Record<TAmountField, string>>(
		() =>
			Object.fromEntries(
				AMOUNT_FIELDS.map((field) => [
					field,
					// `deductions` here is the other deductions; the attendance ones have their own fields (B-39).
					row ? minorToRupiah(field === 'deductions' ? row.deductions - attendanceDeductions(row) : row[field]) : '',
				]),
			) as Record<TAmountField, string>,
	);
	const [attendance, setAttendance] = useState<Record<TAttendanceField, string>>(
		() => Object.fromEntries(ATTENDANCE_FIELDS.map((field) => [field, row && row[field] > 0 ? minorToRupiah(row[field]) : ''])) as Record<TAttendanceField, string>,
	);
	const [notes, setNotes] = useState(row?.notes ?? '');
	const minor = Object.fromEntries(AMOUNT_FIELDS.map((field) => [field, rupiahToMinor(amounts[field])])) as Record<TAmountField, number>;
	const attendanceMinor = Object.fromEntries(ATTENDANCE_FIELDS.map((field) => [field, rupiahToMinor(attendance[field])])) as Record<TAttendanceField, number>;
	const net = minor.baseSalary + minor.allowances + minor.overtimePay + minor.bonus - minor.deductions - attendanceDeductions(attendanceMinor);

	return (
		<Dialog open onOpenChange={(next) => !next && onClose()}>
			<DialogContent>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						void onSave({ period, employeeId, ...minor, ...attendanceMinor, notes: notes.trim() || null });
					}}
				>
					<DialogHeader>
						<DialogTitle>{row ? t('hr:salary.edit') : t('hr:salary.add')}</DialogTitle>
						<DialogDescription>{t('hr:salary.amountHint')}</DialogDescription>
					</DialogHeader>
					<FieldGroup className='py-4'>
						<Field>
							<FieldLabel htmlFor='salary-employee'>{t('hr:field.employee')}</FieldLabel>
							{row ? <p className='text-sm'>{row.employeeName}</p> : <EmployeeCombobox id='salary-employee' required value={employeeId} onChange={setEmployeeId} />}
						</Field>
						<div className='grid gap-3 sm:grid-cols-2'>
							{AMOUNT_FIELDS.map((field) => (
								<Field key={field}>
									<FieldLabel htmlFor={`salary-${field}`}>{field === 'deductions' ? t('hr:salary.otherDeductions') : t(`hr:${AMOUNT_LABEL[field]}`)}</FieldLabel>
									<MoneyInput
										id={`salary-${field}`}
										required={field === 'baseSalary'}
										value={amounts[field]}
										onValueChange={(value) => setAmounts({ ...amounts, [field]: value })}
									/>
								</Field>
							))}
						</div>
						<div className='flex flex-col gap-1'>
							<p className='text-sm font-medium'>{t('hr:salary.attendanceDeductions')}</p>
							<p className='text-xs text-muted-foreground'>{t('hr:salary.attendanceDeductionsHint')}</p>
						</div>
						<div className='grid gap-3 sm:grid-cols-2'>
							{ATTENDANCE_FIELDS.map((field) => (
								<Field key={field}>
									<FieldLabel htmlFor={`salary-${field}`} optional>
										{t(`hr:${ATTENDANCE_LABEL[field]}`)}
									</FieldLabel>
									<MoneyInput id={`salary-${field}`} value={attendance[field]} onValueChange={(value) => setAttendance({ ...attendance, [field]: value })} />
								</Field>
							))}
							<Field>
								<FieldLabel>{t('hr:salary.net')}</FieldLabel>
								<p className={`py-2 text-sm font-medium ${net < 0 ? 'text-destructive' : ''}`}>{formatIdr(net)}</p>
							</Field>
						</div>
						<Field>
							<FieldLabel htmlFor='salary-notes' optional>{t('hr:field.notes')}</FieldLabel>
							<Input id='salary-notes' maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} />
						</Field>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={busy || !employeeId || net < 0}>
							{t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
