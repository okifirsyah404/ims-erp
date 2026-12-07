import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { MoneyInput } from '@/components/money-input';
import { toast } from '@/components/toast';
import { formatAmount, rupiahToMinor } from '@/lib/format';
import { focusControl } from '@/lib/form-validation';
import { createTaxRecord, previewTax, type TTaxType } from '@/lib/tax-api';
import { MonthSelect, YearSelect } from './tax-period-select';

type TRecordErrors = Partial<Record<'tax-record-type' | 'tax-record-year' | 'tax-record-month' | 'tax-record-base', string>>;

/**
 * Creates one draft tax workpaper (ERP-0016).
 *
 * @remarks
 * "Calculate tax" reads the effective rate for the chosen period without
 * saving anything. Only the taxable base is entered here; the tax amount is
 * computed by the server and cannot be typed directly. U-7f (P7-6): Save is
 * disabled only while saving, empty fields are worded under each field and
 * summed up at the top, a server refusal stays on the dialog; the period is a
 * month-name and a year select.
 */
export function TaxRecordCreateDialog({
	types,
	onClose,
}: {
	types: TTaxType[];
	onClose: () => void;
}) {
	const { t } = useTranslation(['tax', 'common']);
	const queryClient = useQueryClient();
	const [taxTypeId, setTaxTypeId] = useState('');
	const [periodYear, setPeriodYear] = useState(() => String(new Date().getFullYear()));
	const [periodMonth, setPeriodMonth] = useState(() => String(new Date().getMonth() + 1));
	const [taxableBase, setTaxableBase] = useState('');
	const [preview, setPreview] = useState<string | null>(null);
	const [errors, setErrors] = useState<TRecordErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const activeTypes = types.filter((type) => type.isActive);
	const selectedType = activeTypes.find((type) => type.id === taxTypeId);
	const date = `${periodYear}-${periodMonth.padStart(2, '0')}-01`;
	const baseMinor = rupiahToMinor(taxableBase);

	const runPreview = useMutation({
		mutationFn: () => previewTax({ taxTypeId, taxableBase: baseMinor, date }),
		onSuccess: (result) =>
			setPreview(
				t('tax:records.previewResult', {
					amount: formatAmount(result.taxAmount),
					rate: result.rate,
					date: result.effectiveFrom,
				}),
			),
		onError: (error: Error) => setFormMessage(error.message),
	});

	const create = useMutation({
		mutationFn: () =>
			createTaxRecord({
				taxTypeId,
				periodYear: Number(periodYear),
				periodMonth: Number(periodMonth),
				taxableBase: baseMinor,
			}),
		onSuccess: async () => {
			toast.success(t('tax:records.created'));
			await queryClient.invalidateQueries({ queryKey: ['tax-records'] });
			await queryClient.invalidateQueries({ queryKey: ['tax-recap'] });
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	function validate(): TRecordErrors {
		const next: TRecordErrors = {};
		const required = (label: string) => t('common:formError.required', { label });
		if (!taxTypeId) next['tax-record-type'] = required(t('tax:records.taxType'));
		if (!periodYear) next['tax-record-year'] = required(t('tax:recap.year'));
		if (!periodMonth) next['tax-record-month'] = required(t('tax:recap.month'));
		if (taxableBase === '') next['tax-record-base'] = required(t('tax:records.taxableBase'));
		return next;
	}

	/** Runs the checks; true when the form may be used (P7-6). */
	function check(): boolean {
		setFormMessage(null);
		const found = validate();
		setErrors(found);
		const first = Object.keys(found)[0];
		if (first) {
			focusControl(first);
			return false;
		}
		return true;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<FormDialog
			open
			onOpenChange={(open) => !open && onClose()}
			title={t('tax:records.create')}
			description={t('tax:records.description')}
			className='sm:max-w-lg'
		>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
				onSubmit={(event) => {
					event.preventDefault();
					if (check()) create.mutate();
				}}
			>
				<RequiredLegend />
				<FormErrorSummary items={summary} formMessage={formMessage} />
				<Field data-invalid={errors['tax-record-type'] ? true : undefined}>
					<FieldLabel htmlFor='tax-record-type' required>
						{t('tax:records.taxType')}
					</FieldLabel>
					<Select
						value={taxTypeId}
						onValueChange={(value: string | null) => {
							setTaxTypeId(value ?? '');
							setPreview(null);
						}}
					>
						<SelectTrigger id='tax-record-type' className='w-full' aria-invalid={Boolean(errors['tax-record-type'])}>
							<SelectValue placeholder={t('tax:records.taxTypePlaceholder')}>
								{selectedType ? `${selectedType.code} — ${selectedType.name}` : null}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{activeTypes.map((type) => (
								<SelectItem key={type.id} value={type.id}>
									{type.code} — {type.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					{errors['tax-record-type'] && <FieldError>{errors['tax-record-type']}</FieldError>}
				</Field>
				<div className='grid gap-3 sm:grid-cols-2'>
					<Field data-invalid={errors['tax-record-month'] ? true : undefined}>
						<FieldLabel htmlFor='tax-record-month' required>
							{t('tax:recap.month')}
						</FieldLabel>
						<MonthSelect
							id='tax-record-month'
							value={periodMonth}
							placeholder={t('tax:recap.month')}
							invalid={Boolean(errors['tax-record-month'])}
							onChange={(value) => {
								setPeriodMonth(value);
								setPreview(null);
							}}
						/>
						{errors['tax-record-month'] && <FieldError>{errors['tax-record-month']}</FieldError>}
					</Field>
					<Field data-invalid={errors['tax-record-year'] ? true : undefined}>
						<FieldLabel htmlFor='tax-record-year' required>
							{t('tax:recap.year')}
						</FieldLabel>
						<YearSelect
							id='tax-record-year'
							value={periodYear}
							placeholder={t('tax:recap.year')}
							invalid={Boolean(errors['tax-record-year'])}
							onChange={(value) => {
								setPeriodYear(value);
								setPreview(null);
							}}
						/>
						{errors['tax-record-year'] && <FieldError>{errors['tax-record-year']}</FieldError>}
					</Field>
				</div>
				<Field data-invalid={errors['tax-record-base'] ? true : undefined}>
					<FieldLabel htmlFor='tax-record-base' required>
						{t('tax:records.taxableBase')}
					</FieldLabel>
					<MoneyInput
						id='tax-record-base'
						value={taxableBase}
						aria-invalid={Boolean(errors['tax-record-base'])}
						onValueChange={(value) => {
							setTaxableBase(value);
							setPreview(null);
						}}
					/>
					{errors['tax-record-base'] && <FieldError>{errors['tax-record-base']}</FieldError>}
				</Field>
				<div className='flex flex-col gap-2 rounded-md border p-3'>
					<div className='flex flex-wrap items-center gap-2'>
						<Button
							type='button'
							variant='outline'
							disabled={runPreview.isPending}
							onClick={() => {
								if (check()) runPreview.mutate();
							}}
						>
							{t('tax:records.preview')}
						</Button>
						{preview ? <p className='text-sm font-medium tabular-nums'>{preview}</p> : null}
					</div>
					<FieldDescription>{t('tax:records.previewHint')}</FieldDescription>
				</div>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={create.isPending}>
						{create.isPending ? t('common:action.saving') : t('common:action.save')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
