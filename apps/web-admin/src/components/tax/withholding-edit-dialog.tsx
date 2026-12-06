import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { MoneyInput } from '@/components/money-input';
import { toast } from '@/components/toast';
import { minorToRupiah, rupiahToMinor, todayBusinessDate } from '@/lib/format';
import { focusControl } from '@/lib/form-validation';
import { updateWithholding, type TWithholdingRecord } from '@/lib/tax-api';
import { TaxFormSection } from './tax-form-section';
import { WithholdingPeriodFields } from './tax-period-select';
import { periodOfDate, type TPeriodValue } from './withholding-period';
import { WithholdingReferenceFields, referenceOf, referencePayload, type TReferenceValue } from './withholding-reference-fields';

type TEditErrors = Partial<
	Record<
		| 'withholding-edit-date'
		| 'withholding-edit-period-month'
		| 'withholding-edit-period-year'
		| 'withholding-edit-tax'
		| 'withholding-edit-base',
		string
	>
>;

/**
 * Edit dialog for a recorded withholding row: transaction date, bupot period,
 * tax amount and the reference document of the bukti potong.
 *
 * @remarks
 * M10-3 (OC3): the period follows the transaction date until the user edits
 * it; it is always sent, so a manual correction is kept. M10-9: the reference
 * document is optional and sent as null when left empty. The backend only
 * accepts edits while the row is `recorded`; the parent only offers the
 * button on recorded rows, and a late rejection stays on the dialog. U-7f
 * (P7-6): titled sections, every field labelled, Save disabled only while
 * saving, empty fields worded and summed up.
 */
export function WithholdingEditDialog({
	withholding,
	open,
	onOpenChange,
}: {
	withholding: TWithholdingRecord | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['tax', 'common']);
	const queryClient = useQueryClient();

	const [taxAmount, setTaxAmount] = useState(() => minorToRupiah(withholding?.taxAmount ?? 0));
	const [transactionDate, setTransactionDate] = useState(() => withholding?.transactionDate ?? todayBusinessDate());
	const [period, setPeriod] = useState<TPeriodValue>(() =>
		withholding?.periodYear != null && withholding.periodMonth != null
			? { year: String(withholding.periodYear), month: String(withholding.periodMonth) }
			: periodOfDate(withholding?.transactionDate ?? todayBusinessDate()),
	);
	/** The period follows the date only while it still matches it. */
	const [periodFollowsDate, setPeriodFollowsDate] = useState(() => {
		const derived = periodOfDate(withholding?.transactionDate ?? todayBusinessDate());
		return derived.year === period.year && derived.month === period.month;
	});
	const [reference, setReference] = useState<TReferenceValue>(() => referenceOf(withholding));
	/** ERP-0258: a customer's bukti potong; its amount is the receipt journal line. */
	const isCredit = withholding?.direction === 'withheld_from_us';
	const [baseAmount, setBaseAmount] = useState(() => minorToRupiah(withholding?.baseAmount ?? 0));
	const [slipNumber, setSlipNumber] = useState(() => withholding?.withholdingSlipNumber ?? '');
	const [errors, setErrors] = useState<TEditErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const submit = useMutation({
		mutationFn: () =>
			updateWithholding(withholding!.id, {
				...(isCredit
					? { baseAmount: rupiahToMinor(baseAmount), withholdingSlipNumber: slipNumber.trim() || null }
					: { taxAmount: rupiahToMinor(taxAmount) }),
				transactionDate,
				periodYear: Number(period.year),
				periodMonth: Number(period.month),
				...referencePayload(reference),
			}),
		onSuccess: async () => {
			toast.success(t('tax:withholding.updated'));
			onOpenChange(false);
			await queryClient.invalidateQueries({ queryKey: ['tax-withholding'] });
		},
		onError: (mutationError: Error) => setFormMessage(mutationError.message),
	});

	function validate(): TEditErrors {
		const next: TEditErrors = {};
		const required = (label: string) => t('common:formError.required', { label });
		if (!transactionDate) next['withholding-edit-date'] = required(t('tax:withholding.transactionDate'));
		if (!period.month) next['withholding-edit-period-month'] = required(t('tax:withholding.periodMonth'));
		if (!period.year) next['withholding-edit-period-year'] = required(t('tax:withholding.periodYear'));
		if (!isCredit && taxAmount === '') next['withholding-edit-tax'] = required(t('tax:withholding.taxAmount'));
		if (isCredit && baseAmount === '') next['withholding-edit-base'] = required(t('tax:withholding.baseAmount'));
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));
	const counterparty = withholding?.counterpartyName ?? withholding?.counterpartyType;

	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('tax:withholding.editTitle')}
			description={
				<>
					<span className='font-mono'>{withholding?.code}</span>
					{counterparty ? ` — ${counterparty}` : null}
				</>
			}
			className='sm:max-w-2xl'
		>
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
					submit.mutate();
				}}
			>
				<div className='flex flex-col gap-3'>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />
				</div>
				<TaxFormSection title={t('tax:withholding.period')} description={t('tax:withholding.periodHint')}>
					<Field data-invalid={errors['withholding-edit-date'] ? true : undefined}>
						<FieldLabel htmlFor='withholding-edit-date' required>
							{t('tax:withholding.transactionDate')}
						</FieldLabel>
						<DatePicker
							id='withholding-edit-date'
							className='sm:max-w-60'
							aria-invalid={Boolean(errors['withholding-edit-date'])}
							value={transactionDate}
							onChange={(next) => {
								setTransactionDate(next);
								if (periodFollowsDate && next !== '') setPeriod(periodOfDate(next));
							}}
						/>
						{errors['withholding-edit-date'] ? (
							<FieldError>{errors['withholding-edit-date']}</FieldError>
						) : (
							<FieldDescription>{t('tax:withholding.transactionDateHint')}</FieldDescription>
						)}
					</Field>
					<WithholdingPeriodFields
						idPrefix='withholding-edit-period'
						value={period}
						errors={{ month: errors['withholding-edit-period-month'], year: errors['withholding-edit-period-year'] }}
						onChange={(next) => {
							setPeriod(next);
							setPeriodFollowsDate(false);
						}}
					/>
				</TaxFormSection>
				<TaxFormSection title={t('tax:withholding.section.amount')}>
					<div className='grid gap-4 sm:grid-cols-2'>
						<Field data-invalid={errors['withholding-edit-tax'] ? true : undefined}>
							<FieldLabel htmlFor='withholding-edit-tax' required={!isCredit}>
								{t('tax:withholding.taxAmount')}
							</FieldLabel>
							<MoneyInput
								id='withholding-edit-tax'
								aria-invalid={Boolean(errors['withholding-edit-tax'])}
								value={taxAmount}
								disabled={isCredit}
								onValueChange={setTaxAmount}
							/>
							{errors['withholding-edit-tax'] ? (
								<FieldError>{errors['withholding-edit-tax']}</FieldError>
							) : isCredit ? (
								<FieldDescription>{t('tax:withholding.creditAmountHint')}</FieldDescription>
							) : null}
						</Field>
						{isCredit ? (
							<>
								<Field data-invalid={errors['withholding-edit-base'] ? true : undefined}>
									<FieldLabel htmlFor='withholding-edit-base' required>
										{t('tax:withholding.baseAmount')}
									</FieldLabel>
									<MoneyInput
										id='withholding-edit-base'
										aria-invalid={Boolean(errors['withholding-edit-base'])}
										value={baseAmount}
										onValueChange={setBaseAmount}
									/>
									{errors['withholding-edit-base'] ? (
										<FieldError>{errors['withholding-edit-base']}</FieldError>
									) : (
										<FieldDescription>{t('tax:withholding.creditBaseHint')}</FieldDescription>
									)}
								</Field>
								<Field className='sm:col-span-2'>
									<FieldLabel htmlFor='withholding-edit-slip' optional>
										{t('tax:withholding.slipNumber')}
									</FieldLabel>
									<Input
										id='withholding-edit-slip'
										maxLength={40}
										value={slipNumber}
										onChange={(event) => setSlipNumber(event.target.value)}
									/>
									<FieldDescription>{t('tax:withholding.slipNumberHint')}</FieldDescription>
								</Field>
							</>
						) : null}
					</div>
				</TaxFormSection>
				<TaxFormSection title={t('tax:withholding.reference')} description={t('tax:withholding.referenceHint')}>
					<WithholdingReferenceFields idPrefix='withholding-edit-reference' value={reference} onChange={setReference} />
				</TaxFormSection>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={() => onOpenChange(false)}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={submit.isPending}>
						{submit.isPending ? t('common:action.saving') : t('common:action.save')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
