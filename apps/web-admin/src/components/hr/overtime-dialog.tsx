import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { TimePicker } from '@ims-erp/ui/components/time-picker';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { toast } from '@/components/toast';
import { focusControl } from '@/lib/form-validation';
import { formatIdr, todayBusinessDate } from '@/lib/format';
import { createOvertime, overtimeEstimateQueryOptions, type TOvertime, updateOvertime } from '@/lib/hr-records-api';

/** Minutes from `start` to `end` (`HH:MM`); an end before the start ran past midnight (the server's rule). */
export function overtimeMinutes(start: string, end: string): number {
	const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
	const span = minutes(end) - minutes(start);
	return span > 0 ? span : span + 24 * 60;
}

/** Hours as the server stores them: two decimals. */
export const minutesToHours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

type TOvertimeErrors = Partial<Record<'overtime-employee' | 'overtime-start' | 'overtime-end', string>>;

/**
 * Record or edit an overtime (U-21).
 *
 * @remarks
 * Start and end times with the app's time picker (RU-15); the duration shows
 * at once ("2 h 30 min") and the estimated pay is asked from the server with
 * the payroll's own rule: hours rounded down to the half hour, the employee's
 * own rate, the company rate or the PP 35/2021 formula (RU-16), or "not
 * computed" when overtime pay is off. P7-6 form pattern.
 */
export function OvertimeDialog({ overtime, onClose }: { overtime?: TOvertime | null; onClose: () => void }) {
	const { t } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const [employeeId, setEmployeeId] = useState(overtime?.employeeId ?? '');
	const [workDate, setWorkDate] = useState(overtime?.workDate ?? todayBusinessDate());
	const [startTime, setStartTime] = useState(overtime?.startTime ?? '17:00');
	const [endTime, setEndTime] = useState(overtime?.endTime ?? '');
	const [reason, setReason] = useState(overtime?.reason ?? '');
	const [errors, setErrors] = useState<TOvertimeErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const minutes = startTime && endTime && startTime !== endTime ? overtimeMinutes(startTime, endTime) : 0;
	const hours = minutesToHours(minutes);
	const estimate = useQuery({ ...overtimeEstimateQueryOptions({ employeeId, workDate, hours }), enabled: Boolean(employeeId && workDate && hours > 0) });

	function validate(): TOvertimeErrors {
		const next: TOvertimeErrors = {};
		if (!employeeId) next['overtime-employee'] = t('common:formError.required', { label: t('hr:field.employee') });
		if (!startTime) next['overtime-start'] = t('common:formError.required', { label: t('hr:overtime.start') });
		if (!endTime) next['overtime-end'] = t('common:formError.required', { label: t('hr:overtime.end') });
		else if (startTime === endTime) next['overtime-end'] = t('hr:overtime.sameTime');
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));
	const estimateText = () => {
		if (!estimate.data) return estimate.isFetching ? t('hr:overtime.estimating') : null;
		if (estimate.data.rule === 'off') return t('hr:overtime.payOff');
		return t('hr:overtime.estimate', { amount: formatIdr(estimate.data.pay), hours: estimate.data.paidHours, rule: t(`hr:overtime.rule.${estimate.data.rule}`) });
	};

	return (
		<FormDialog open onOpenChange={(next) => !next && onClose()} title={overtime ? t('hr:overtime.edit') : t('hr:overtime.new')} className='sm:max-w-2xl'>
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
						const input = { employeeId, workDate, startTime, endTime, reason: reason.trim() || null };
						await (overtime ? updateOvertime(overtime.id, input) : createOvertime(input));
						await queryClient.invalidateQueries({ queryKey: ['hr'] });
						toast.success(overtime ? t('hr:request.updated') : t('hr:overtime.created'));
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
				<div className='grid gap-4 sm:grid-cols-2'>
					<Field data-invalid={errors['overtime-employee'] ? true : undefined}>
						<FieldLabel htmlFor='overtime-employee' required>
							{t('hr:field.employee')}
						</FieldLabel>
						<EmployeeCombobox id='overtime-employee' required value={employeeId} onChange={setEmployeeId} />
						{errors['overtime-employee'] && <FieldError>{errors['overtime-employee']}</FieldError>}
					</Field>
					<Field>
						<FieldLabel htmlFor='overtime-date' required>
							{t('hr:field.date')}
						</FieldLabel>
						<DatePicker id='overtime-date' required value={workDate} onChange={setWorkDate} />
					</Field>
					<Field data-invalid={errors['overtime-start'] ? true : undefined}>
						<FieldLabel htmlFor='overtime-start' required>
							{t('hr:overtime.start')}
						</FieldLabel>
						<TimePicker id='overtime-start' value={startTime} onChange={setStartTime} />
						{errors['overtime-start'] && <FieldError>{errors['overtime-start']}</FieldError>}
					</Field>
					<Field data-invalid={errors['overtime-end'] ? true : undefined}>
						<FieldLabel htmlFor='overtime-end' required>
							{t('hr:overtime.end')}
						</FieldLabel>
						<TimePicker id='overtime-end' value={endTime} onChange={setEndTime} />
						{errors['overtime-end'] ? <FieldError>{errors['overtime-end']}</FieldError> : <FieldDescription>{t('hr:overtime.endHint')}</FieldDescription>}
					</Field>
				</div>
				<div role='status' aria-live='polite' className='rounded-md border bg-muted/40 px-3 py-2 text-sm'>
					<p className='font-medium'>
						{minutes > 0 ? t('hr:overtime.duration', { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : t('hr:overtime.durationEmpty')}
					</p>
					{minutes > 0 && employeeId && <p className='text-muted-foreground'>{estimateText()}</p>}
					<p className='text-xs text-muted-foreground'>{t('hr:overtime.roundingHint')}</p>
				</div>
				<Field>
					<FieldLabel htmlFor='overtime-reason' optional>
						{t('hr:field.reason')}
					</FieldLabel>
					<Textarea id='overtime-reason' rows={2} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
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
