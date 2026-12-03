import { MoneyInput } from '@/components/money-input';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { FieldLabel } from '@/components/form/field-label';
import { toast } from '@/components/toast';
import { minorToRupiah, rupiahToMinor, todayBusinessDate } from '@/lib/format';
import { updateWithholding, type TWithholdingRecord } from '@/lib/tax-api';
import { isValidPeriod, periodOfDate, type TPeriodValue } from './withholding-period';
import { WithholdingReferenceFields, referenceOf, referencePayload, type TReferenceValue } from './withholding-reference-fields';

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/**
 * Month and year inputs of a bupot period (M10-3). The caller fills them from
 * the transaction date and stops following the date once the user edits them.
 */
export function WithholdingPeriodFields({
	value,
	onChange,
	idPrefix,
}: {
	value: TPeriodValue;
	onChange: (value: TPeriodValue) => void;
	idPrefix: string;
}) {
	const { t, i18n } = useTranslation(['tax']);
	const monthName = new Intl.DateTimeFormat(
		i18n.language === 'en' ? 'en-GB' : 'id-ID',
		{ month: 'long', timeZone: 'UTC' },
	);
	return (
		<div className='flex gap-2'>
			<Select
				value={value.month}
				onValueChange={(month: string | null) => onChange({ ...value, month: month ?? '' })}
			>
				<SelectTrigger id={`${idPrefix}-month`} aria-label={t('tax:withholding.periodMonth')} className='w-36'>
					<SelectValue>
						{value.month === ''
							? t('tax:withholding.periodMonth')
							: monthName.format(Date.UTC(2000, Number(value.month) - 1, 1))}
					</SelectValue>
				</SelectTrigger>
				<SelectContent>
					{MONTHS.map((month) => (
						<SelectItem key={month} value={String(month)}>
							{monthName.format(Date.UTC(2000, month - 1, 1))}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<Input
				id={`${idPrefix}-year`}
				aria-label={t('tax:withholding.periodYear')}
				className='w-24'
				inputMode='numeric'
				maxLength={4}
				placeholder={t('tax:withholding.periodYear')}
				value={value.year}
				onChange={(event) =>
					onChange({ ...value, year: event.target.value.replace(/\D/g, '') })
				}
			/>
		</div>
	);
}

/**
 * Edit dialog for a recorded withholding row: transaction date, bupot period,
 * tax amount and the reference document of the bukti potong.
 *
 * @remarks
 * M10-3 (OC3): the period follows the transaction date until the user edits
 * it; it is always sent, so a manual correction is kept. M10-9: the reference
 * document is optional and sent as null when left empty. The backend only
 * accepts edits while the row is `recorded`; the parent only offers the
 * button on recorded rows, and a late rejection surfaces as a toast.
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

	const [taxAmount, setTaxAmount] = useState(() =>
		minorToRupiah(withholding?.taxAmount ?? 0),
	);
	const [transactionDate, setTransactionDate] = useState(
		() => withholding?.transactionDate ?? todayBusinessDate(),
	);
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
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const value = Number(isCredit ? baseAmount : taxAmount);
	const invalid =
		(isCredit ? baseAmount : taxAmount) === '' ||
		!Number.isFinite(value) ||
		value < 0 ||
		slipNumber.trim().length > 40 ||
		transactionDate === '' ||
		!isValidPeriod(period) ||
		submit.isPending;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t('tax:withholding.editTitle')}</DialogTitle>
					<DialogDescription>
						<span className='font-mono'>{withholding?.code}</span>
						{withholding?.counterpartyName ?? withholding?.counterpartyType
							? ` — ${withholding?.counterpartyName ?? withholding?.counterpartyType}`
							: null}
					</DialogDescription>
				</DialogHeader>
				<form
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (!invalid) submit.mutate();
					}}
				>
					<Field>
						<FieldLabel htmlFor='withholding-edit-date' required>
							{t('tax:withholding.transactionDate')}
						</FieldLabel>
						<DatePicker
							id='withholding-edit-date'
							value={transactionDate}
							required
							onChange={(next) => {
								setTransactionDate(next);
								if (periodFollowsDate && next !== '') setPeriod(periodOfDate(next));
							}}
						/>
						<FieldDescription>{t('tax:withholding.transactionDateHint')}</FieldDescription>
					</Field>
					<Field>
						<FieldLabel htmlFor='withholding-edit-period-month' required>
							{t('tax:withholding.period')}
						</FieldLabel>
						<WithholdingPeriodFields
							idPrefix='withholding-edit-period'
							value={period}
							onChange={(next) => {
								setPeriod(next);
								setPeriodFollowsDate(false);
							}}
						/>
						<FieldDescription>{t('tax:withholding.periodHint')}</FieldDescription>
					</Field>
					<Field>
						<FieldLabel htmlFor='withholding-edit-tax' required={!isCredit}>
							{t('tax:withholding.taxAmount')}
						</FieldLabel>
						<MoneyInput
							id='withholding-edit-tax'
							value={taxAmount}
							required={!isCredit}
							disabled={isCredit}
							onValueChange={setTaxAmount}
						/>
						{isCredit ? <FieldDescription>{t('tax:withholding.creditAmountHint')}</FieldDescription> : null}
					</Field>
					{isCredit ? (
						<>
							<Field>
								<FieldLabel htmlFor='withholding-edit-base' required>
									{t('tax:withholding.baseAmount')}
								</FieldLabel>
								<MoneyInput
									id='withholding-edit-base'
									value={baseAmount}
									required
									onValueChange={setBaseAmount}
								/>
								<FieldDescription>{t('tax:withholding.creditBaseHint')}</FieldDescription>
							</Field>
							<Field>
								<FieldLabel htmlFor='withholding-edit-slip'>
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
					<Field>
						<FieldLabel htmlFor='withholding-edit-reference-type'>
							{t('tax:withholding.reference')}
						</FieldLabel>
						<WithholdingReferenceFields
							idPrefix='withholding-edit-reference'
							value={reference}
							onChange={setReference}
						/>
						<FieldDescription>{t('tax:withholding.referenceHint')}</FieldDescription>
					</Field>
					<DialogFooter>
						<Button
							type='button'
							variant='outline'
							onClick={() => onOpenChange(false)}
						>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={invalid}>
							{t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
