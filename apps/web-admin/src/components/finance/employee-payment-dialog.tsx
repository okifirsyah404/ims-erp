import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { MoneyInput } from '@/components/money-input';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { cashBankAccountsQueryOptions, createPayment, type TEmployeePayableType, toMinor } from '@/lib/finance-api';
import { focusControl } from '@/lib/form-validation';
import { formatIdr, minorToRupiah } from '@/lib/format';
import { CashBankAccountCombobox } from './cash-bank-account-combobox';

/** Field errors of the dialog, by control id. */
type TEmployeePaymentErrors = Partial<Record<'emp-pay-account' | 'emp-pay-date' | 'emp-pay-amount', string>>;

/**
 * Drafts a payment to or from an employee (ERP-0144): an advance
 * disbursement, a settlement or claim pay-out, or cash returned against an
 * advance. The payment then goes through submit, approve and execute in the
 * employee payments table (maker-checker on payments is unchanged).
 *
 * @remarks
 * P7-6 form pattern (U-7f): `*` on required fields, the create button
 * disabled only while saving, errors under each field and summed up at the
 * top, a server refusal kept on the dialog.
 */
export function EmployeePaymentDialog({
	employeeId,
	payableType,
	payableId,
	amount,
	exact,
	direction,
	title,
	onClose,
}: {
	employeeId: string;
	payableType: TEmployeePayableType;
	payableId: string;
	/** Minor units: the full amount (exact) or the most that may be allocated. */
	amount: number;
	exact: boolean;
	direction: 'out' | 'in';
	title: string;
	onClose: () => void;
}) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const accounts = useQuery(cashBankAccountsQueryOptions());
	const [accountId, setAccountId] = useState('');
	const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [value, setValue] = useState(minorToRupiah(amount));
	const [reference, setReference] = useState('');
	const [errors, setErrors] = useState<TEmployeePaymentErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const minor = exact ? amount : toMinor(value);
	const save = useMutation({
		mutationFn: () =>
			createPayment({
				paymentType: direction === 'out' ? 'disbursement' : 'receipt',
				counterpartyType: 'employee',
				counterpartyId: employeeId,
				amount: minor,
				paymentMethod: 'bank_transfer',
				paymentDate: date,
				cashBankAccountId: accountId,
				referenceNumber: reference.trim() || null,
				allocations: [{ payableType, payableId, amount: minor }],
			}),
		onSuccess: () => {
			toast.success(t('finance:employeePayment.drafted'));
			void queryClient.invalidateQueries({ queryKey: ['payments'] });
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	function validate(): TEmployeePaymentErrors {
		const next: TEmployeePaymentErrors = {};
		const amountLabel = t('finance:common.amount');
		if (!accountId) next['emp-pay-account'] = t('common:formError.required', { label: t('finance:cashBank.title') });
		if (!date) next['emp-pay-date'] = t('common:formError.required', { label: t('finance:common.date') });
		if (minor <= 0) next['emp-pay-amount'] = t('finance:form.positive', { label: amountLabel });
		else if (minor > amount) next['emp-pay-amount'] = t('common:formError.max', { label: amountLabel, max: formatIdr(amount) });
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-md'>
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
						<DialogTitle>{title}</DialogTitle>
						<DialogDescription>{t('finance:employeePayment.hint')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />
					<Field data-invalid={errors['emp-pay-account'] ? true : undefined}>
						<FieldLabel htmlFor='emp-pay-account' required>
							{t('finance:cashBank.title')}
						</FieldLabel>
						<CashBankAccountCombobox
							id='emp-pay-account'
							accounts={accounts.data ?? []}
							value={accountId}
							onChange={setAccountId}
							invalid={Boolean(errors['emp-pay-account'])}
							required
						/>
						{errors['emp-pay-account'] && <FieldError>{errors['emp-pay-account']}</FieldError>}
					</Field>
					<div className='grid gap-3 sm:grid-cols-2'>
						<Field data-invalid={errors['emp-pay-date'] ? true : undefined}>
							<FieldLabel htmlFor='emp-pay-date' required>
								{t('finance:common.date')}
							</FieldLabel>
							<DatePicker id='emp-pay-date' value={date} onChange={setDate} />
							{errors['emp-pay-date'] && <FieldError>{errors['emp-pay-date']}</FieldError>}
						</Field>
						<Field data-invalid={errors['emp-pay-amount'] ? true : undefined}>
							<FieldLabel htmlFor='emp-pay-amount' required>
								{t('finance:common.amount')}
							</FieldLabel>
							<MoneyInput
								id='emp-pay-amount'
								aria-invalid={Boolean(errors['emp-pay-amount'])}
								value={exact ? minorToRupiah(amount) : value}
								onValueChange={setValue}
								disabled={exact}
							/>
							{errors['emp-pay-amount'] && <FieldError>{errors['emp-pay-amount']}</FieldError>}
						</Field>
					</div>
					<Field>
						<FieldLabel htmlFor='emp-pay-ref' optional>
							{t('finance:employeePayment.reference')}
						</FieldLabel>
						<Input id='emp-pay-ref' value={reference} onChange={(event) => setReference(event.target.value)} />
					</Field>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={save.isPending}>
							{t('finance:employeePayment.create')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
