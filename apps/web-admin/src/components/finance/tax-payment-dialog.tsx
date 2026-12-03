import { MoneyInput } from '@/components/money-input';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { FieldLabel } from '@/components/form/field-label';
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
import { isRecapLinePayable, recapQueryOptions } from '@/lib/tax-api';

const NONE = 'none';
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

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
 * from the tax recap, the period and recap come prefilled.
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
	const { t } = useTranslation(['finance', 'common', 'tax']);
	const queryClient = useQueryClient();
	const [role, setRole] = useState<TPayrollPaymentRole>(PAYROLL_PAYMENT_ROLES[0]);
	const [accountId, setAccountId] = useState(NONE);
	const [date, setDate] = useState(todayBusinessDate);
	const [period, setPeriod] = useState(() => (initial ? { year: initial.year, month: initial.month } : previousPeriod(todayBusinessDate())));
	const [recordId, setRecordId] = useState(initial?.taxRecordId ?? NONE);
	const [amount, setAmount] = useState(() => (initial ? fromMinor(initial.remaining) : ''));
	const [reference, setReference] = useState('');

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
		onError: (e: Error) => toast.error(e.message),
	});

	const minor = toMinor(amount);
	const withinRemaining = mode === 'payroll' || (selected !== null && minor <= selected.remaining);
	const valid = accountId !== NONE && minor > 0 && reference.trim() !== '' && withinRemaining && (mode === 'payroll' || selected !== null);

	const choosePeriod = (next: { year: number; month: number }) => {
		setPeriod(next);
		setRecordId(NONE);
		setAmount('');
	};

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (valid) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{mode === 'payroll' ? t('finance:payrollPayment.title') : t('finance:taxPayment.title')}</DialogTitle>
						<DialogDescription>{mode === 'payroll' ? t('finance:payrollPayment.hint') : t('finance:taxPayment.hint')}</DialogDescription>
					</DialogHeader>
					{mode === 'payroll' ? (
						<Field>
							<FieldLabel htmlFor='tax-role'>{t('finance:taxPayment.liability')}</FieldLabel>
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
										<SelectTrigger id='tax-period-month' aria-label={t('finance:taxPayment.month')} className='w-28'>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{MONTHS.map((value) => (
												<SelectItem key={value} value={String(value)}>
													{value}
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
							<Field>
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
									<SelectTrigger id='tax-record'>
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
							</Field>
						</>
					)}
					<Field>
						<FieldLabel htmlFor='tax-account' required>
							{t('finance:cashBank.title')}
						</FieldLabel>
						<Select value={accountId} onValueChange={(v: string | null) => setAccountId(v ?? NONE)}>
							<SelectTrigger id='tax-account'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={NONE}>{t('finance:common.none')}</SelectItem>
								{accounts
									.filter((account) => account.isActive)
									.map((account) => (
										<SelectItem key={account.id} value={account.id}>
											{account.code} — {account.name}
										</SelectItem>
									))}
							</SelectContent>
						</Select>
					</Field>
					<div className='grid gap-3 sm:grid-cols-2'>
						<Field>
							<FieldLabel htmlFor='tax-date' required>
								{t('finance:common.date')}
							</FieldLabel>
							<DatePicker id='tax-date' value={date} onChange={setDate} />
						</Field>
						<Field>
							<FieldLabel htmlFor='tax-amount' required>
								{t('finance:common.amount')}
							</FieldLabel>
							<MoneyInput id='tax-amount' value={amount} onValueChange={setAmount} />
							{mode === 'tax' ? (
								<FieldDescription className={withinRemaining ? undefined : 'text-destructive'}>
									{t('finance:taxPayment.amountHint')}
								</FieldDescription>
							) : null}
						</Field>
					</div>
					<Field>
						<FieldLabel htmlFor='tax-reference' required>
							{mode === 'payroll' ? t('finance:payrollPayment.reference') : t('finance:taxPayment.reference')}
						</FieldLabel>
						<Input id='tax-reference' maxLength={100} value={reference} onChange={(event) => setReference(event.target.value)} />
					</Field>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={!valid || save.isPending}>
							{save.isPending ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
