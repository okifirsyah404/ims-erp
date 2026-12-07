import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { acceptOrFocus, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { toast } from '@/components/toast';
import { ensurePeriod } from '@/lib/finance-api';
import { MonthSelect } from './month-select';

/**
 * Opens (or reuses) the accounting period for one month.
 *
 * @remarks
 * ERP-0167: this is the only way a fresh environment gets a period, and every
 * goods receipt needs one. The backend `ensurePeriod` is idempotent.
 * P7-6 form pattern (F41): the year is a number field and the month a picker
 * of month names; Save is never disabled for a wrong year, the error is worded
 * under the field, and a server refusal stays on the dialog.
 */
export function PeriodDialog({
	defaultYear,
	defaultMonth,
	onClose,
}: {
	defaultYear: number;
	defaultMonth: number;
	onClose: () => void;
}) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const [year, setYear] = useState(String(defaultYear));
	const [month, setMonth] = useState(Math.min(12, Math.max(1, defaultMonth)));
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const ensure = useMutation({
		mutationFn: () => ensurePeriod(Number(year), month),
		onSuccess: () => {
			toast.success(t('finance:periods.created'));
			void queryClient.invalidateQueries({ queryKey: ['periods'] });
			void queryClient.invalidateQueries({ queryKey: ['close-checklist'] });
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	function validate(): TFormErrors {
		const label = t('finance:closing.year');
		if (!year.trim()) return { 'period-year': t('common:formError.required', { label }) };
		if (!/^\d{4}$/.test(year.trim())) return { 'period-year': t('common:formError.invalidFormatExample', { label, example: String(defaultYear) }) };
		return {};
	}

	return (
		<FormDialog
			open
			onOpenChange={(open) => !open && onClose()}
			title={t('finance:periods.create')}
			description={t('finance:periods.createHint')}
			className='sm:max-w-sm'
		>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
				onSubmit={(event) => {
					event.preventDefault();
					setFormMessage(null);
					if (acceptOrFocus(validate(), setErrors)) ensure.mutate();
				}}
			>
				<RequiredLegend />
				<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
				<div className='grid gap-3 sm:grid-cols-2'>
					<Field data-invalid={errors['period-year'] ? true : undefined}>
						<FieldLabel htmlFor='period-year' required>
							{t('finance:closing.year')}
						</FieldLabel>
						<Input
							id='period-year'
							type='number'
							inputMode='numeric'
							min={2000}
							max={2100}
							step={1}
							aria-invalid={Boolean(errors['period-year'])}
							value={year}
							onChange={(event) => setYear(event.target.value)}
						/>
						<FieldDescription>{t('finance:periods.yearHint')}</FieldDescription>
						{errors['period-year'] && <FieldError>{errors['period-year']}</FieldError>}
					</Field>
					<Field>
						<FieldLabel htmlFor='period-month' required>
							{t('finance:closing.month')}
						</FieldLabel>
						<MonthSelect id='period-month' value={month} onChange={setMonth} />
					</Field>
				</div>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={ensure.isPending}>
						{ensure.isPending ? t('common:action.saving') : t('finance:periods.create')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
