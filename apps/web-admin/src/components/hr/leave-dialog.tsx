import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Paperclip, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { toast } from '@/components/toast';
import { focusControl } from '@/lib/form-validation';
import { todayBusinessDate } from '@/lib/format';
import {
	createLeave,
	leaveBalancesQueryOptions,
	leaveRequestsQueryOptions,
	leaveTypesQueryOptions,
	type TLeaveRequest,
	type TLeaveType,
	updateLeave,
} from '@/lib/hr-records-api';

const DAY_MS = 86_400_000;

/** Working days of a leave range: every date except Sundays, the server's rule (`leaveDates`). */
export function leaveWorkingDays(start: string, end: string): number {
	if (!start || !end || end < start) return 0;
	let days = 0;
	for (let at = Date.parse(`${start}T00:00:00Z`); at <= Date.parse(`${end}T00:00:00Z`); at += DAY_MS) {
		if (new Date(at).getUTCDay() !== 0) days += 1;
	}
	return days;
}

/** Whether two inclusive date ranges share a day. */
export function rangesOverlap(a: { startDate: string; endDate: string }, b: { startDate: string; endDate: string }): boolean {
	return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

/** U-20 (RU-14): the type that writes `sick` attendance needs the doctor's letter. */
export const typeNeedsAttachment = (type: Pick<TLeaveType, 'attendanceStatus'> | undefined) => type?.attendanceStatus === 'sick';

type TLeaveErrors = Partial<Record<'leave-employee' | 'leave-type-first' | 'leave-end' | 'leave-file', string>>;

/**
 * Record a leave request, or edit `leave` while it is submitted (U-20).
 *
 * @remarks
 * A wide dialog: the employee (searchable), the leave type as radio buttons
 * with the year's remaining quota once an employee is chosen (D31), the dates
 * with the working days counted at once and a warning when they overlap
 * another request or exceed the quota (D32), the attachment (required for a
 * sick leave, RU-14) and the reason. P7-6 form pattern; the server repeats
 * every check.
 */
export function LeaveDialog({ leave, onClose }: { leave?: TLeaveRequest; onClose: () => void }) {
	const { t } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const types = useQuery(leaveTypesQueryOptions());
	const [employeeId, setEmployeeId] = useState(leave?.employeeId ?? '');
	const [leaveTypeId, setLeaveTypeId] = useState(leave?.leaveType?.id ?? '');
	const [startDate, setStartDate] = useState(leave?.startDate ?? todayBusinessDate());
	const [endDate, setEndDate] = useState(leave?.endDate ?? todayBusinessDate());
	const [reason, setReason] = useState(leave?.reason ?? '');
	const [file, setFile] = useState<File | null>(null);
	const [errors, setErrors] = useState<TLeaveErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const year = Number((startDate || todayBusinessDate()).slice(0, 4));
	const balances = useQuery(leaveBalancesQueryOptions(employeeId, year));
	const others = useQuery({ ...leaveRequestsQueryOptions({ employeeId, page: 1 }), enabled: Boolean(employeeId) });
	const activeTypes = (types.data ?? []).filter((item) => item.isActive !== false || item.id === leave?.leaveType?.id);
	const type = activeTypes.find((item) => item.id === leaveTypeId);
	const balance = (balances.data ?? []).find((item) => item.leaveType.id === leaveTypeId);
	const days = leaveWorkingDays(startDate, endDate);
	const overlapping = (others.data?.data ?? []).filter(
		(other) => other.id !== leave?.id && (other.status === 'submitted' || other.status === 'approved') && rangesOverlap(other, { startDate, endDate }),
	);
	const overQuota = Boolean(type?.usesQuota && balance && days > balance.remaining);
	const needsFile = typeNeedsAttachment(type);
	const hasFile = Boolean(file) || (leave?.attachments?.length ?? 0) > 0;

	function validate(): TLeaveErrors {
		const next: TLeaveErrors = {};
		if (!employeeId) next['leave-employee'] = t('common:formError.required', { label: t('hr:field.employee') });
		if (!leaveTypeId) next['leave-type-first'] = t('common:formError.required', { label: t('hr:leave.type') });
		if (endDate < startDate) next['leave-end'] = t('common:formError.dateOrder', { label: t('hr:leave.end'), other: t('hr:leave.start') });
		else if (days === 0) next['leave-end'] = t('hr:leave.noWorkingDays');
		if (needsFile && !hasFile) next['leave-file'] = t('hr:leave.attachmentRequired');
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<FormDialog open onOpenChange={(next) => !next && onClose()} title={leave ? t('hr:leave.edit') : t('hr:leave.new')} className='sm:max-w-2xl'>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
				onSubmit={async (event) => {
					event.preventDefault();
					setFormMessage(null);
					const found = validate();
					setErrors(found);
					const first = Object.keys(found)[0];
					if (first) return focusControl(first);
					setBusy(true);
					try {
						const input = { employeeId, leaveTypeId, startDate, endDate, reason: reason.trim() || null };
						await (leave ? updateLeave(leave.id, input, file) : createLeave(input, file));
						await queryClient.invalidateQueries({ queryKey: ['hr'] });
						toast.success(leave ? t('hr:request.updated') : t('hr:leave.created'));
						onClose();
					} catch (cause) {
						setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
					} finally {
						setBusy(false);
					}
				}}
			>
				<RequiredLegend />
				<FormErrorSummary items={summary} formMessage={formMessage} />
				<Field data-invalid={errors['leave-employee'] ? true : undefined}>
					<FieldLabel htmlFor='leave-employee' required>
						{t('hr:field.employee')}
					</FieldLabel>
					<EmployeeCombobox id='leave-employee' required value={employeeId} onChange={setEmployeeId} />
					{errors['leave-employee'] && <FieldError>{errors['leave-employee']}</FieldError>}
				</Field>
				<Field data-invalid={errors['leave-type-first'] ? true : undefined}>
					<FieldLabel required>{t('hr:leave.type')}</FieldLabel>
					<div role='radiogroup' aria-label={t('hr:leave.type')} className='grid gap-2 sm:grid-cols-2'>
						{activeTypes.map((item, index) => {
							const itemBalance = (balances.data ?? []).find((row) => row.leaveType.id === item.id);
							return (
								<label
									key={item.id}
									className='flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent'
								>
									<input
										type='radio'
										name='leave-type'
										id={index === 0 ? 'leave-type-first' : undefined}
										className='mt-1'
										checked={leaveTypeId === item.id}
										onChange={() => setLeaveTypeId(item.id)}
									/>
									<span>
										<span className='font-medium'>{item.name}</span>
										<span className='block text-xs text-muted-foreground'>
											{item.usesQuota
												? employeeId && itemBalance
													? t('hr:leave.remainingOf', { remaining: itemBalance.remaining, quota: itemBalance.leaveType.annualQuotaDays })
													: t('hr:leave.quotaPerYear', { quota: item.annualQuotaDays })
												: t('hr:leave.noQuota')}
											{typeNeedsAttachment(item) ? ` · ${t('hr:leave.needsLetter')}` : ''}
										</span>
									</span>
								</label>
							);
						})}
					</div>
					{errors['leave-type-first'] && <FieldError>{errors['leave-type-first']}</FieldError>}
				</Field>
				<div className='grid gap-4 sm:grid-cols-2'>
					<Field>
						<FieldLabel htmlFor='leave-start' required>
							{t('hr:leave.start')}
						</FieldLabel>
						<DatePicker id='leave-start' required value={startDate} onChange={setStartDate} />
					</Field>
					<Field data-invalid={errors['leave-end'] ? true : undefined}>
						<FieldLabel htmlFor='leave-end' required>
							{t('hr:leave.end')}
						</FieldLabel>
						<DatePicker id='leave-end' required min={startDate} value={endDate} onChange={setEndDate} />
						{errors['leave-end'] && <FieldError>{errors['leave-end']}</FieldError>}
					</Field>
				</div>
				<div role='status' aria-live='polite' className='flex flex-col gap-1 text-sm'>
					<p className='font-medium'>{t('hr:leave.workingDays', { count: days })}</p>
					{overQuota && balance && (
						<p className='flex items-center gap-1.5 text-amber-700 dark:text-amber-400'>
							<TriangleAlert className='size-4 shrink-0' aria-hidden />
							{t('hr:leave.overQuota', { remaining: balance.remaining })}
						</p>
					)}
					{overlapping.length > 0 && (
						<p className='flex items-center gap-1.5 text-amber-700 dark:text-amber-400'>
							<TriangleAlert className='size-4 shrink-0' aria-hidden />
							{t('hr:leave.overlapWarning', { start: overlapping[0]!.startDate, end: overlapping[0]!.endDate })}
						</p>
					)}
				</div>
				<Field data-invalid={errors['leave-file'] ? true : undefined}>
					<FieldLabel htmlFor='leave-file' required={needsFile} optional={!needsFile}>
						{t('hr:leave.attachment')}
					</FieldLabel>
					<Input id='leave-file' type='file' accept='application/pdf,image/png,image/jpeg,image/webp' onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
					{(leave?.attachments ?? []).map((attachment) => (
						<p key={attachment.fileId} className='flex items-center gap-1 text-xs text-muted-foreground'>
							<Paperclip className='size-3' aria-hidden />
							{attachment.fileName}
						</p>
					))}
					{errors['leave-file'] ? <FieldError>{errors['leave-file']}</FieldError> : <FieldDescription>{needsFile ? t('hr:leave.attachmentSickHint') : t('hr:leave.attachmentHint')}</FieldDescription>}
				</Field>
				<Field>
					<FieldLabel htmlFor='leave-reason' optional>
						{t('hr:field.reason')}
					</FieldLabel>
					<Textarea id='leave-reason' rows={2} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
				</Field>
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
