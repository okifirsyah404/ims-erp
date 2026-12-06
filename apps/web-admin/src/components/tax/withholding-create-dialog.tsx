import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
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
import { rupiahToMinor, todayBusinessDate } from '@/lib/format';
import { focusControl } from '@/lib/form-validation';
import { createWithholding, type TTaxType } from '@/lib/tax-api';
import { TaxFormSection } from './tax-form-section';
import { WithholdingPeriodFields } from './tax-period-select';
import { periodOfDate, type TPeriodValue } from './withholding-period';
import { EMPTY_REFERENCE, WithholdingReferenceFields, referencePayload, type TReferenceValue } from './withholding-reference-fields';

type TWithholdingErrors = Partial<
	Record<
		| 'withholding-new-code'
		| 'withholding-new-type'
		| 'withholding-new-base'
		| 'withholding-new-tax'
		| 'withholding-new-date'
		| 'withholding-new-period-month'
		| 'withholding-new-period-year',
		string
	>
>;

/**
 * Records one withholding we made (ERP-0016) in a dialog (U-10 D6; it used to
 * sit inline on the page).
 *
 * @remarks
 * The counterparty is plain text, no cross-module check (D11). M10-3 (OC3):
 * the transaction date defaults to today (Asia/Jakarta) and the bupot period
 * follows it until the user corrects it, so the row reaches the Coretax
 * export of its month. The reference document is optional (M10-9). U-7f
 * (P7-6): titled sections, every field labelled, Save disabled only while
 * saving, empty fields worded and summed up, a server refusal kept on the
 * dialog. The payload is the one the inline form sent.
 */
export function WithholdingCreateDialog({ types, onClose }: { types: TTaxType[]; onClose: () => void }) {
	const { t } = useTranslation(['tax', 'common']);
	const queryClient = useQueryClient();
	const [code, setCode] = useState('');
	const [taxTypeId, setTaxTypeId] = useState('');
	const [counterparty, setCounterparty] = useState('');
	const [baseAmount, setBaseAmount] = useState('');
	const [taxAmount, setTaxAmount] = useState('');
	const [transactionDate, setTransactionDate] = useState(todayBusinessDate);
	const [period, setPeriod] = useState<TPeriodValue>(() => periodOfDate(todayBusinessDate()));
	const [periodFollowsDate, setPeriodFollowsDate] = useState(true);
	const [reference, setReference] = useState<TReferenceValue>(EMPTY_REFERENCE);
	const [errors, setErrors] = useState<TWithholdingErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const activeTypes = types.filter((row) => row.isActive);
	const selectedType = activeTypes.find((row) => row.id === taxTypeId);

	const create = useMutation({
		mutationFn: () =>
			createWithholding({
				code,
				taxTypeId,
				counterpartyType: counterparty || null,
				baseAmount: rupiahToMinor(baseAmount),
				taxAmount: rupiahToMinor(taxAmount),
				transactionDate,
				periodYear: Number(period.year),
				periodMonth: Number(period.month),
				...referencePayload(reference),
			}),
		onSuccess: async () => {
			toast.success(t('tax:withholding.created'));
			await queryClient.invalidateQueries({ queryKey: ['tax-withholding'] });
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	function validate(): TWithholdingErrors {
		const next: TWithholdingErrors = {};
		const required = (label: string) => t('common:formError.required', { label });
		if (!code.trim()) next['withholding-new-code'] = required(t('tax:withholding.code'));
		if (!taxTypeId) next['withholding-new-type'] = required(t('tax:records.taxType'));
		if (baseAmount === '') next['withholding-new-base'] = required(t('tax:withholding.baseAmount'));
		if (taxAmount === '') next['withholding-new-tax'] = required(t('tax:withholding.taxAmount'));
		if (!transactionDate) next['withholding-new-date'] = required(t('tax:withholding.transactionDate'));
		if (!period.month) next['withholding-new-period-month'] = required(t('tax:withholding.periodMonth'));
		if (!period.year) next['withholding-new-period-year'] = required(t('tax:withholding.periodYear'));
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<FormDialog open onOpenChange={(open) => !open && onClose()} title={t('tax:withholding.create')} className='sm:max-w-2xl'>
			<form
				noValidate
				className='flex flex-col gap-6 pt-2'
				onSubmit={(event) => {
					event.preventDefault();
					setFormMessage(null);
					const found = validate();
					setErrors(found);
					const first = Object.keys(found)[0];
					if (first) return focusControl(first);
					create.mutate();
				}}
			>
				<div className='flex flex-col gap-3'>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />
				</div>
				<TaxFormSection title={t('tax:withholding.section.main')}>
					<div className='grid gap-4 sm:grid-cols-2'>
						<Field data-invalid={errors['withholding-new-code'] ? true : undefined}>
							<FieldLabel htmlFor='withholding-new-code' required>
								{t('tax:withholding.code')}
							</FieldLabel>
							<Input
								id='withholding-new-code'
								maxLength={32}
								aria-invalid={Boolean(errors['withholding-new-code'])}
								value={code}
								onChange={(event) => setCode(event.target.value)}
							/>
							{errors['withholding-new-code'] && <FieldError>{errors['withholding-new-code']}</FieldError>}
						</Field>
						<Field data-invalid={errors['withholding-new-type'] ? true : undefined}>
							<FieldLabel htmlFor='withholding-new-type' required>
								{t('tax:records.taxType')}
							</FieldLabel>
							<Select value={taxTypeId} onValueChange={(value: string | null) => setTaxTypeId(value ?? '')}>
								<SelectTrigger id='withholding-new-type' className='w-full' aria-invalid={Boolean(errors['withholding-new-type'])}>
									<SelectValue placeholder={t('tax:records.taxTypePlaceholder')}>
										{selectedType ? `${selectedType.code} — ${selectedType.name}` : null}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{activeTypes.map((row) => (
										<SelectItem key={row.id} value={row.id}>
											{row.code} — {row.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							{errors['withholding-new-type'] && <FieldError>{errors['withholding-new-type']}</FieldError>}
						</Field>
						<Field className='sm:col-span-2'>
							<FieldLabel htmlFor='withholding-new-counterparty' optional>
								{t('tax:withholding.counterparty')}
							</FieldLabel>
							<Input
								id='withholding-new-counterparty'
								placeholder={t('tax:withholding.counterpartyPlaceholder')}
								value={counterparty}
								onChange={(event) => setCounterparty(event.target.value)}
							/>
						</Field>
						<Field data-invalid={errors['withholding-new-base'] ? true : undefined}>
							<FieldLabel htmlFor='withholding-new-base' required>
								{t('tax:withholding.baseAmount')}
							</FieldLabel>
							<MoneyInput
								id='withholding-new-base'
								aria-invalid={Boolean(errors['withholding-new-base'])}
								value={baseAmount}
								onValueChange={setBaseAmount}
							/>
							{errors['withholding-new-base'] && <FieldError>{errors['withholding-new-base']}</FieldError>}
						</Field>
						<Field data-invalid={errors['withholding-new-tax'] ? true : undefined}>
							<FieldLabel htmlFor='withholding-new-tax' required>
								{t('tax:withholding.taxAmount')}
							</FieldLabel>
							<MoneyInput
								id='withholding-new-tax'
								aria-invalid={Boolean(errors['withholding-new-tax'])}
								value={taxAmount}
								onValueChange={setTaxAmount}
							/>
							{errors['withholding-new-tax'] && <FieldError>{errors['withholding-new-tax']}</FieldError>}
						</Field>
					</div>
				</TaxFormSection>
				<TaxFormSection title={t('tax:withholding.period')} description={t('tax:withholding.periodHint')}>
					<Field data-invalid={errors['withholding-new-date'] ? true : undefined}>
						<FieldLabel htmlFor='withholding-new-date' required>
							{t('tax:withholding.transactionDate')}
						</FieldLabel>
						<DatePicker
							id='withholding-new-date'
							className='sm:max-w-60'
							aria-invalid={Boolean(errors['withholding-new-date'])}
							value={transactionDate}
							onChange={(next) => {
								setTransactionDate(next);
								if (periodFollowsDate && next !== '') setPeriod(periodOfDate(next));
							}}
						/>
						{errors['withholding-new-date'] ? (
							<FieldError>{errors['withholding-new-date']}</FieldError>
						) : (
							<FieldDescription>{t('tax:withholding.transactionDateHint')}</FieldDescription>
						)}
					</Field>
					<WithholdingPeriodFields
						idPrefix='withholding-new-period'
						value={period}
						errors={{ month: errors['withholding-new-period-month'], year: errors['withholding-new-period-year'] }}
						onChange={(next) => {
							setPeriod(next);
							setPeriodFollowsDate(false);
						}}
					/>
				</TaxFormSection>
				<TaxFormSection title={t('tax:withholding.reference')} description={t('tax:withholding.referenceHint')}>
					<WithholdingReferenceFields idPrefix='withholding-new-reference' value={reference} onChange={setReference} />
				</TaxFormSection>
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
