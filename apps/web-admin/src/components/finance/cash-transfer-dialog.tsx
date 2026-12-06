import { MoneyInput } from '@/components/money-input';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { postCashBankTransfer, toMinor, type TCashBankAccount } from '@/lib/finance-api';
import { focusControl } from '@/lib/form-validation';
import { formatAmount } from '@/lib/format';
import { CashBankAccountCombobox } from './cash-bank-account-combobox';

/** Field errors of the dialog, by control id. */
type TTransferErrors = Partial<Record<'transfer-from' | 'transfer-to' | 'transfer-date' | 'transfer-amount', string>>;

/**
 * Moves funds between two cash/bank accounts (M09-15): cash deposit to the
 * bank, cash withdrawal, petty-cash top-up. The server writes one journal and
 * a movement on each account.
 *
 * @remarks
 * P7-6 form pattern (U-7f, F22): required fields carry `*` (not "Required."
 * in the help text), two columns so the form fits without scrolling, checks
 * on Save, a refusal kept on the dialog.
 */
export function CashTransferDialog({ accounts, onClose }: { accounts: TCashBankAccount[]; onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const [fromId, setFromId] = useState('');
	const [toId, setToId] = useState('');
	const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [amount, setAmount] = useState('');
	const [description, setDescription] = useState('');
	const [reference, setReference] = useState('');
	const [errors, setErrors] = useState<TTransferErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const from = accounts.find((account) => account.isActive && account.id === fromId) ?? null;
	const amountMinor = amount === '' ? 0 : toMinor(amount);

	const save = useMutation({
		mutationFn: () =>
			postCashBankTransfer({
				fromAccountId: fromId,
				toAccountId: toId,
				transactionDate: date,
				amount: amountMinor,
				description: description.trim() || null,
				referenceNumber: reference.trim() || null,
			}),
		onSuccess: () => {
			toast.success(t('finance:cashTransfer.created'));
			void queryClient.invalidateQueries({ queryKey: ['cash-bank-accounts'] });
			void queryClient.invalidateQueries({ queryKey: ['cash-bank-transactions'] });
			onClose();
		},
		onError: (e: Error) => setFormMessage(e.message),
	});

	function validate(): TTransferErrors {
		const next: TTransferErrors = {};
		const required = (label: string) => t('common:formError.required', { label });
		if (!fromId) next['transfer-from'] = required(t('finance:cashTransfer.from'));
		if (!toId) next['transfer-to'] = required(t('finance:cashTransfer.to'));
		else if (toId === fromId) next['transfer-to'] = t('finance:cashTransfer.sameAccount');
		if (!date) next['transfer-date'] = required(t('finance:common.date'));
		if (amountMinor <= 0) next['transfer-amount'] = t('finance:form.positive', { label: t('finance:common.amount') });
		else if (from !== null && amountMinor > from.currentBalance) next['transfer-amount'] = t('finance:cashTransfer.insufficient');
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-2xl'>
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
						<DialogTitle>{t('finance:cashTransfer.title')}</DialogTitle>
						<DialogDescription>{t('finance:cashTransfer.description')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />
					<div className='grid gap-4 sm:grid-cols-2'>
						<Field data-invalid={errors['transfer-from'] ? true : undefined}>
							<FieldLabel htmlFor='transfer-from' required>
								{t('finance:cashTransfer.from')}
							</FieldLabel>
							<CashBankAccountCombobox
								id='transfer-from'
								accounts={accounts}
								value={fromId}
								onChange={setFromId}
								invalid={Boolean(errors['transfer-from'])}
								required
							/>
							<FieldDescription>
								{t('finance:cashTransfer.fromHint')}
								{from ? ` ${t('finance:cashTransfer.fromBalance', { balance: formatAmount(from.currentBalance) })}` : null}
							</FieldDescription>
							{errors['transfer-from'] && <FieldError>{errors['transfer-from']}</FieldError>}
						</Field>
						<Field data-invalid={errors['transfer-to'] ? true : undefined}>
							<FieldLabel htmlFor='transfer-to' required>
								{t('finance:cashTransfer.to')}
							</FieldLabel>
							<CashBankAccountCombobox
								id='transfer-to'
								accounts={accounts}
								value={toId}
								onChange={setToId}
								exclude={fromId || undefined}
								invalid={Boolean(errors['transfer-to'])}
								required
							/>
							<FieldDescription>{t('finance:cashTransfer.toHint')}</FieldDescription>
							{errors['transfer-to'] && <FieldError>{errors['transfer-to']}</FieldError>}
						</Field>
						<Field data-invalid={errors['transfer-date'] ? true : undefined}>
							<FieldLabel htmlFor='transfer-date' required>
								{t('finance:common.date')}
							</FieldLabel>
							<DatePicker id='transfer-date' value={date} onChange={setDate} />
							<FieldDescription>{t('finance:cashTransfer.dateHint')}</FieldDescription>
							{errors['transfer-date'] && <FieldError>{errors['transfer-date']}</FieldError>}
						</Field>
						<Field data-invalid={errors['transfer-amount'] ? true : undefined}>
							<FieldLabel htmlFor='transfer-amount' required>
								{t('finance:common.amount')}
							</FieldLabel>
							<MoneyInput id='transfer-amount' aria-invalid={Boolean(errors['transfer-amount'])} value={amount} onValueChange={setAmount} />
							<FieldDescription>{t('finance:cashTransfer.amountHint')}</FieldDescription>
							{errors['transfer-amount'] && <FieldError>{errors['transfer-amount']}</FieldError>}
						</Field>
						<Field>
							<FieldLabel htmlFor='transfer-description' optional>
								{t('finance:common.description')}
							</FieldLabel>
							<Input
								id='transfer-description'
								value={description}
								maxLength={500}
								onChange={(event) => setDescription(event.target.value)}
							/>
							<FieldDescription>{t('finance:cashTransfer.descriptionHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor='transfer-reference' optional>
								{t('finance:cashTransfer.reference')}
							</FieldLabel>
							<Input
								id='transfer-reference'
								value={reference}
								maxLength={100}
								onChange={(event) => setReference(event.target.value)}
							/>
							<FieldDescription>{t('finance:cashTransfer.referenceHint')}</FieldDescription>
						</Field>
					</div>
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
