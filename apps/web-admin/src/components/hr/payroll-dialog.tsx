import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { MoneyInput } from '@/components/money-input';
import { focusControl } from '@/lib/form-validation';
import { formatIdr, minorToRupiah, rupiahToMinor } from '@/lib/format';
import {
	attendanceDeductions,
	SALARY_ALLOWANCE_CATEGORIES,
	SALARY_DEDUCTION_CATEGORIES,
	type saveSalary,
	type TSalaryItemKind,
	type TSalaryRow,
} from '@/lib/hr-records-api';

const INCOME = ['baseSalary', 'allowances', 'overtimePay', 'bonus'] as const;
type TIncome = (typeof INCOME)[number];
const ATTENDANCE = ['absenceDeduction', 'unpaidLeaveDeduction', 'lateDeduction', 'prorateDeduction'] as const;
type TAttendance = (typeof ATTENDANCE)[number];

/** One editable item line (rupiah text while typing). */
type TLine = { kind: TSalaryItemKind; category: string; description: string; amount: string };

/** Net pay of the form: income + allowance lines − attendance deductions − deduction lines − other deductions. */
export function payrollNet(input: { income: Record<TIncome, number>; attendance: Record<TAttendance, number>; other: number; lines: { kind: TSalaryItemKind; amount: number }[] }): number {
	const lines = input.lines.reduce((sum, line) => sum + (line.kind === 'allowance' ? line.amount : -line.amount), 0);
	return INCOME.reduce((sum, key) => sum + input.income[key], 0) + lines - attendanceDeductions(input.attendance) - input.other;
}

/**
 * Add or edit an employee's salary of a month (U-23).
 *
 * @remarks
 * A wide two-column dialog: income on the left (base salary, fixed
 * allowances, overtime pay, bonus, plus allowance lines), deductions on the
 * right (the four attendance deductions, deduction lines such as cash
 * advance or fine, RU-18), the net pay computed at once and the note that
 * is printed on the payslip. Employees who already have a row this month
 * are not offered again. The server stores the fixed allowances plus the
 * allowance lines as `allowances`, and adds the lines to the deductions.
 */
export function PayrollDialog({
	period,
	row,
	takenEmployeeIds,
	busy,
	onClose,
	onSave,
}: {
	period: string;
	row: TSalaryRow | null;
	takenEmployeeIds: string[];
	busy: boolean;
	onClose: () => void;
	onSave: (input: Parameters<typeof saveSalary>[0]) => Promise<void>;
}) {
	const { t } = useTranslation(['hr', 'common']);
	const rowLines = row?.items ?? [];
	const lineAllowances = rowLines.filter((line) => line.kind === 'allowance').reduce((sum, line) => sum + line.amount, 0);
	const lineDeductions = rowLines.filter((line) => line.kind === 'deduction').reduce((sum, line) => sum + line.amount, 0);
	const [employeeId, setEmployeeId] = useState(row?.employeeId ?? '');
	const [income, setIncome] = useState<Record<TIncome, string>>(() => ({
		baseSalary: row ? minorToRupiah(row.baseSalary) : '',
		// The stored allowances include the lines; the field is the fixed part.
		allowances: row ? minorToRupiah(row.allowances - lineAllowances) : '',
		overtimePay: row ? minorToRupiah(row.overtimePay) : '',
		bonus: row ? minorToRupiah(row.bonus) : '',
	}));
	const [attendance, setAttendance] = useState<Record<TAttendance, string>>(
		() => Object.fromEntries(ATTENDANCE.map((key) => [key, row && row[key] > 0 ? minorToRupiah(row[key]) : ''])) as Record<TAttendance, string>,
	);
	// Older rows may carry other deductions typed as one number; they stay editable.
	const [other, setOther] = useState(row ? minorToRupiah(Math.max(0, row.deductions - attendanceDeductions(row) - lineDeductions)) : '');
	const [lines, setLines] = useState<TLine[]>(() =>
		rowLines.map((line) => ({ kind: line.kind, category: line.category, description: line.description ?? '', amount: minorToRupiah(line.amount) })),
	);
	const [notes, setNotes] = useState(row?.notes ?? '');
	const [error, setError] = useState<string | null>(null);

	const incomeMinor = Object.fromEntries(INCOME.map((key) => [key, rupiahToMinor(income[key])])) as Record<TIncome, number>;
	const attendanceMinor = Object.fromEntries(ATTENDANCE.map((key) => [key, rupiahToMinor(attendance[key])])) as Record<TAttendance, number>;
	const lineMinor = lines.map((line) => ({ ...line, amount: rupiahToMinor(line.amount) }));
	const net = payrollNet({ income: incomeMinor, attendance: attendanceMinor, other: rupiahToMinor(other), lines: lineMinor });

	const addLine = (kind: TSalaryItemKind) =>
		setLines((current) => [...current, { kind, category: kind === 'allowance' ? 'transport' : 'cash_advance', description: '', amount: '' }]);
	const setLine = (index: number, patch: Partial<TLine>) => setLines((current) => current.map((line, at) => (at === index ? { ...line, ...patch } : line)));

	const lineEditor = (kind: TSalaryItemKind) => (
		<div className='flex flex-col gap-2'>
			{lines.map((line, index) =>
				line.kind !== kind ? null : (
					<div key={index} className='grid grid-cols-[8rem_1fr_7rem_auto] items-center gap-2'>
						<Select value={line.category} onValueChange={(value: string | null) => setLine(index, { category: value ?? line.category })}>
							<SelectTrigger aria-label={t('hr:salary.itemCategory')} className='w-full'>
								<SelectValue>{(value: string) => t(`hr:salary.itemCategoryOption.${value as 'other'}`)}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{(kind === 'allowance' ? SALARY_ALLOWANCE_CATEGORIES : SALARY_DEDUCTION_CATEGORIES).map((category) => (
									<SelectItem key={category} value={category}>
										{t(`hr:salary.itemCategoryOption.${category}`)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<Input aria-label={t('hr:salary.itemDescription')} placeholder={t('hr:salary.itemDescription')} maxLength={200} value={line.description} onChange={(event) => setLine(index, { description: event.target.value })} />
						<MoneyInput aria-label={t('hr:salary.itemAmount')} value={line.amount} onValueChange={(value) => setLine(index, { amount: value })} />
						<Button type='button' variant='ghost' size='icon' aria-label={t('hr:salary.itemRemove')} onClick={() => setLines((current) => current.filter((_, at) => at !== index))}>
							<Trash2 className='size-4' />
						</Button>
					</div>
				),
			)}
			<Button type='button' variant='outline' size='sm' className='self-start' onClick={() => addLine(kind)}>
				<Plus className='size-4' data-icon='inline-start' />
				{kind === 'allowance' ? t('hr:salary.addAllowance') : t('hr:salary.addDeduction')}
			</Button>
		</div>
	);

	return (
		<FormDialog open onOpenChange={(next) => !next && onClose()} title={row ? t('hr:salary.edit') : t('hr:salary.add')} description={t('hr:salary.amountHint')} className='sm:max-w-4xl'>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
				onSubmit={(event) => {
					event.preventDefault();
					setError(null);
					if (!employeeId) {
						setError(t('common:formError.required', { label: t('hr:field.employee') }));
						return focusControl('salary-employee');
					}
					if (!income.baseSalary) {
						setError(t('common:formError.required', { label: t('hr:salary.base') }));
						return focusControl('salary-baseSalary');
					}
					if (lineMinor.some((line) => line.amount <= 0)) {
						setError(t('hr:salary.itemAmountRequired'));
						return;
					}
					if (net < 0) {
						setError(t('hr:salary.netNegative'));
						return;
					}
					void onSave({
						period,
						employeeId,
						...incomeMinor,
						deductions: rupiahToMinor(other),
						...attendanceMinor,
						notes: notes.trim() || null,
						items: lineMinor.map((line) => ({ kind: line.kind, category: line.category, description: line.description.trim() || null, amount: line.amount })),
					});
				}}
			>
				<RequiredLegend />
				<Field>
					<FieldLabel htmlFor='salary-employee' required>
						{t('hr:field.employee')}
					</FieldLabel>
					{row ? <p className='text-sm font-medium'>{row.employeeName}</p> : <EmployeeCombobox id='salary-employee' required value={employeeId} onChange={setEmployeeId} exclude={takenEmployeeIds} />}
					{!row && <FieldDescription>{t('hr:salary.takenHint')}</FieldDescription>}
				</Field>
				<div className='grid gap-6 md:grid-cols-2'>
					<section className='flex flex-col gap-3'>
						<h3 className='text-sm font-semibold'>{t('hr:salary.income')}</h3>
						{INCOME.map((key) => (
							<Field key={key}>
								<FieldLabel htmlFor={`salary-${key}`} required={key === 'baseSalary'} optional={key !== 'baseSalary'}>
									{key === 'allowances' ? t('hr:salary.fixedAllowances') : t(`hr:salary.${key === 'baseSalary' ? 'base' : key === 'overtimePay' ? 'overtime' : 'bonus'}`)}
								</FieldLabel>
								<MoneyInput id={`salary-${key}`} value={income[key]} onValueChange={(value) => setIncome({ ...income, [key]: value })} />
							</Field>
						))}
						<p className='text-xs font-medium text-muted-foreground'>{t('hr:salary.allowanceLines')}</p>
						{lineEditor('allowance')}
					</section>
					<section className='flex flex-col gap-3'>
						<h3 className='text-sm font-semibold'>{t('hr:salary.deductionsTitle')}</h3>
						<p className='text-xs text-muted-foreground'>{t('hr:salary.attendanceDeductionsHint')}</p>
						<div className='grid gap-3 sm:grid-cols-2'>
							{ATTENDANCE.map((key) => (
								<Field key={key}>
									<FieldLabel htmlFor={`salary-${key}`} optional>
										{t(`hr:salary.${key}`)}
									</FieldLabel>
									<MoneyInput id={`salary-${key}`} value={attendance[key]} onValueChange={(value) => setAttendance({ ...attendance, [key]: value })} />
								</Field>
							))}
						</div>
						<p className='text-xs font-medium text-muted-foreground'>{t('hr:salary.deductionLines')}</p>
						{lineEditor('deduction')}
						{rupiahToMinor(other) > 0 && (
							<Field>
								<FieldLabel htmlFor='salary-other' optional>
									{t('hr:salary.otherDeductions')}
								</FieldLabel>
								<MoneyInput id='salary-other' value={other} onValueChange={setOther} />
							</Field>
						)}
					</section>
				</div>
				<div className='flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-4 py-3'>
					<span className='text-sm font-medium'>{t('hr:salary.net')}</span>
					<span className={`text-lg font-semibold tabular-nums ${net < 0 ? 'text-destructive' : ''}`}>{formatIdr(net)}</span>
				</div>
				<Field>
					<FieldLabel htmlFor='salary-notes' optional>
						{t('hr:field.notes')}
					</FieldLabel>
					<Input id='salary-notes' maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} />
					<FieldDescription>{t('hr:salary.notesHint')}</FieldDescription>
				</Field>
				{error && <FieldError>{error}</FieldError>}
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={busy}>
						{busy ? t('common:action.saving') : t('common:action.save')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
