import { MoneyInput } from '@/components/money-input';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import {
	PAYROLL_PAYMENT_ROLES,
	payPayroll,
	payTax,
	type TCashBankAccount,
	type TPayrollPaymentRole,
	toMinor,
} from '@/lib/finance-api';
import { formatIdr, minorToRupiah as fromMinor, todayBusinessDate } from '@/lib/format';
import { focusControl } from '@/lib/form-validation';
import { isRecapLinePayable, recapQueryOptions } from '@/lib/tax-api';
import { CashBankAccountCombobox } from './cash-bank-account-combobox';

const NONE = 'none';
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/** Field errors of the dialog, by control id. */
type TTaxPaymentErrors = Partial<Record<'tax-record' | 'tax-account' | 'tax-date' | 'tax-amount' | 'tax-reference', string>>;

/** The month before a business date: tax of a month is paid in the next one. */
function previousPeriod(date: string): { year: number; month: number } {
	const [year, month] = date.split('-').map(Number) as [number, number];
	return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

/**
 * Pays a liability from a cash or bank account: the tax of one period recap
 * to the state (M10-11, ERP-0259) or, in `payroll` mode, salaries and BPJS
 * (ERP-0138).
 *
 * @remarks
 * Tax mode: finance picks the period and one recap that still has tax
 * remaining (verified or filed); the amount starts at the remaining tax and
 * cannot exceed it. The liability account follows the tax kind on the server
 * (PPN, PPh 21, PPh 25, or the withholding payable of the PPh code). Opened
 * from the tax recap, the period and recap come prefilled. P7-6 form pattern
 * (U-7f, F19/F20): the period month is a month name, the rules are plain
 * help text until Save finds a problem, and a refusal stays on the dialog.
 */
export function TaxPaymentDialog({
	accounts,
	onClose,
	mode = 'tax',
	initial,
}: {
	accounts: TCashBankAccount[];
	onClose: () => void;
	mode?: 'tax' | 'payroll';
	/** Prefill from the tax recap (M10-11). */
	initial?: { year: number; month: number; taxRecordId: string; remaining: number };
}) {
	const { t, i18n } = useTranslation(['finance', 'common', 'tax']);
	const queryClient = useQueryClient();
	const [role, setRole] = useState<TPayrollPaymentRole>(PAYROLL_PAYMENT_ROLES[0]);
	const [accountId, setAccountId] = useState('');
	const [date, setDate] = useState(todayBusinessDate);
	const [period, setPeriod] = useState(() => (initial ? { year: initial.year, month: initial.month } : previousPeriod(todayBusinessDate())));
	const [recordId, setRecordId] = useState(initial?.taxRecordId ?? NONE);
	const [amount, setAmount] = useState(() => (initial ? fromMinor(initial.remaining) : ''));
	const [reference, setReference] = useState('');
	const [errors, setErrors] = useState<TTaxPaymentErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const monthName = useMemo(() => {
		const format = new Intl.DateTimeFormat(i18n.language, { month: 'long' });
		return (month: number) => format.format(new Date(2000, month - 1, 1));
	}, [i18n.language]);

	const recap = useQuery({ ...recapQueryOptions(period.year, period.month), enabled: mode === 'tax' });
	const payable = (recap.data?.lines ?? []).filter(isRecapLinePayable);
	const selected = payable.find((line) => line.taxRecordId === recordId) ?? null;

	const save = useMutation({
		mutationFn: () => {
			const common = { cashBankAccountId: accountId, paymentDate: date, amount: toMinor(amount), reference: reference.trim() };
			return mode === 'payroll' ? payPayroll({ ...common, role }) : payTax({ ...common, taxRecordId: recordId });
		},
		onSuccess: () => {
			toast.success(mode === 'payroll' ? t('finance:payrollPayment.recorded') : t('finance:taxPayment.recorded'));
			void queryClient.invalidateQueries({ queryKey: ['cash-bank-accounts'] });
			void queryClient.invalidateQueries({ queryKey: ['cash-bank-transactions'] });
			void queryClient.invalidateQueries({ queryKey: ['tax-recap'] });
			void queryClient.invalidateQueries({ queryKey: ['tax-withholding'] });
			onClose();
		},
		onError: (e: Error) => setFormMessage(e.message),
	});

	const referenceLabel = mode === 'payroll' ? t('finance:payrollPayment.reference') : t('finance:taxPayment.reference');

	function validate(): TTaxPaymentErrors {
		const next: TTaxPaymentErrors = {};
		const required = (label: string) => t('common:formError.required', { label });
		const minor = toMinor(amount);
		if (mode === 'tax' && selected === null) next['tax-record'] = required(t('finance:taxPayment.record'));
		if (!accountId) next['tax-account'] = required(t('finance:cashBank.title'));
		if (!date) next['tax-date'] = required(t('finance:common.date'));
		if (!amount || minor <= 0) next['tax-amount'] = t('finance:form.positive', { label: t('finance:common.amount') });
		else if (mode === 'tax' && selected !== null && minor > selected.remaining) {
			next['tax-amount'] = t('common:formError.exceedsRemaining', { label: t('finance:common.amount'), remaining: formatIdr(selected.remaining) });
		}
		if (!reference.trim()) next['tax-reference'] = required(referenceLabel);
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	const choosePeriod = (next: { year: number; month: number }) => {
		setPeriod(next);
		setRecordId(NONE);
		setAmount('');
	};

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						setFormMessage(null);
						const found = validate();
						setErrors(found);
						const first = Object.keys(found)[0];
						if (first) return focusControl(first);
						save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{mode === 'payroll' ? t('finance:payrollPayment.title') : t('finance:taxPayment.title')}</DialogTitle>
						<DialogDescription>{mode === 'payroll' ? t('finance:payrollPayment.hint') : t('finance:taxPayment.hint')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />
					{mode === 'payroll' ? (
						<Field>
							<FieldLabel htmlFor='tax-role' required>
								{t('finance:payrollPayment.liability')}
							</FieldLabel>
							<Select value={role} onValueChange={(value: string | null) => value && setRole(value as TPayrollPaymentRole)}>
								<SelectTrigger id='tax-role'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{PAYROLL_PAYMENT_ROLES.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`finance:postingRules.role.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
					) : (
						<>
							<Field>
								<FieldLabel htmlFor='tax-period-month' required>
									{t('finance:taxPayment.period')}
								</FieldLabel>
								<div className='flex gap-2'>
									<Select
										value={String(period.month)}
										onValueChange={(value: string | null) => value && choosePeriod({ ...period, month: Number(value) })}
									>
										<SelectTrigger id='tax-period-month' aria-label={t('finance:taxPayment.month')} className='w-40'>
											<SelectValue>{monthName(period.month)}</SelectValue>
										</SelectTrigger>
										<SelectContent>
											{MONTHS.map((value) => (
												<SelectItem key={value} value={String(value)}>
													{monthName(value)}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
									<Input
										aria-label={t('finance:taxPayment.year')}
										className='w-24'
										inputMode='numeric'
										maxLength={4}
										value={String(period.year)}
										onChange={(event) => {
											const year = Number(event.target.value.replace(/\D/g, ''));
											if (year >= 2000 && year <= 2100) choosePeriod({ ...period, year });
										}}
									/>
								</div>
								<FieldDescription>{t('finance:taxPayment.periodHint')}</FieldDescription>
							</Field>
							<Field data-invalid={errors['tax-record'] ? true : undefined}>
								<FieldLabel htmlFor='tax-record' required>
									{t('finance:taxPayment.record')}
								</FieldLabel>
								<Select
									value={recordId}
									onValueChange={(value: string | null) => {
										const line = payable.find((row) => row.taxRecordId === value);
										setRecordId(value ?? NONE);
										setAmount(line ? fromMinor(line.remaining) : '');
									}}
								>
									<SelectTrigger id='tax-record' aria-invalid={Boolean(errors['tax-record'])}>
										<SelectValue>
											{selected
												? `${selected.taxCode ?? selected.code} — ${t('finance:taxPayment.remaining', { amount: formatIdr(selected.remaining) })}`
												: t('finance:taxPayment.recordNone')}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={NONE}>{t('finance:taxPayment.recordNone')}</SelectItem>
										{payable.map((line) => (
											<SelectItem key={line.taxRecordId} value={line.taxRecordId}>
												{line.taxCode ?? line.code} — {t('finance:taxPayment.remaining', { amount: formatIdr(line.remaining) })}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								<FieldDescription>
									{recap.isSuccess && payable.length === 0 ? t('finance:taxPayment.noPayable') : t('finance:taxPayment.recordHint')}
								</FieldDescription>
								{errors['tax-record'] && <FieldError>{errors['tax-record']}</FieldError>}
							</Field>
						</>
					)}
					<Field data-invalid={errors['tax-account'] ? true : undefined}>
						<FieldLabel htmlFor='tax-account' required>
							{t('finance:cashBank.title')}
						</FieldLabel>
						<CashBankAccountCombobox
							id='tax-account'
							accounts={accounts}
							value={accountId}
							onChange={setAccountId}
							invalid={Boolean(errors['tax-account'])}
							required
						/>
						{errors['tax-account'] && <FieldError>{errors['tax-account']}</FieldError>}
					</Field>
					<div className='grid gap-3 sm:grid-cols-2'>
						<Field data-invalid={errors['tax-date'] ? true : undefined}>
							<FieldLabel htmlFor='tax-date' required>
								{t('finance:common.date')}
							</FieldLabel>
							<DatePicker id='tax-date' value={date} onChange={setDate} />
							{errors['tax-date'] && <FieldError>{errors['tax-date']}</FieldError>}
						</Field>
						<Field data-invalid={errors['tax-amount'] ? true : undefined}>
							<FieldLabel htmlFor='tax-amount' required>
								{t('finance:common.amount')}
							</FieldLabel>
							<MoneyInput id='tax-amount' aria-invalid={Boolean(errors['tax-amount'])} value={amount} onValueChange={setAmount} />
							{mode === 'tax' ? <FieldDescription>{t('finance:taxPayment.amountHint')}</FieldDescription> : null}
							{errors['tax-amount'] && <FieldError>{errors['tax-amount']}</FieldError>}
						</Field>
					</div>
					<Field data-invalid={errors['tax-reference'] ? true : undefined}>
						<FieldLabel htmlFor='tax-reference' required>
							{referenceLabel}
						</FieldLabel>
						<Input
							id='tax-reference'
							maxLength={100}
							aria-invalid={Boolean(errors['tax-reference'])}
							value={reference}
							onChange={(event) => setReference(event.target.value)}
						/>
						{errors['tax-reference'] && <FieldError>{errors['tax-reference']}</FieldError>}
					</Field>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={save.isPending}>
							{save.isPending ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
