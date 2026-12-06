import { MoneyInput } from '@/components/money-input';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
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
import { postCashBankMovement, toMinor, type TCashBankAccount, type TAccount } from '@/lib/finance-api';
import { focusControl } from '@/lib/form-validation';
import { AccountCombobox } from './account-combobox';
import { POSTABLE_ACCOUNT_FILTER } from './account-picker';
import { CashBankAccountCombobox } from './cash-bank-account-combobox';

const NONE = 'none';

/** Field errors of the dialog, by control id. */
type TMovementErrors = Partial<Record<'movement-account' | 'movement-date' | 'movement-amount' | 'movement-counterpart', string>>;

/** Cash and bank GL accounts (`1-1xxx`) are the movement's own side, never its counterpart. */
const isCashBankAccount = (account: TAccount) => account.code.startsWith('1-1');

/**
 * Records a cash/bank movement (deposit or withdrawal) that posts its own
 * journal (F3). P7-6 form pattern (U-7f, F23): `*` on required fields, plain
 * help text, checks on Save, a refusal kept on the dialog.
 */
export function CashBankMovementDialog({ accounts, onClose }: { accounts: TCashBankAccount[]; onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const [accountId, setAccountId] = useState('');
	const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [direction, setDirection] = useState<'in' | 'out'>('in');
	const [amount, setAmount] = useState('');
	const [counterpartAccountId, setCounterpartAccountId] = useState(NONE);
	const [description, setDescription] = useState('');
	const [errors, setErrors] = useState<TMovementErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const save = useMutation({
		mutationFn: () =>
			postCashBankMovement({
				cashBankAccountId: accountId,
				transactionDate: date,
				direction,
				amount: toMinor(amount),
				description: description.trim() || null,
				counterpartAccountId,
			}),
		onSuccess: () => {
			toast.success(t('finance:cashBank.movementCreated'));
			void queryClient.invalidateQueries({ queryKey: ['cash-bank-accounts'] });
			void queryClient.invalidateQueries({ queryKey: ['cash-bank-transactions'] });
			onClose();
		},
		onError: (e: Error) => setFormMessage(e.message),
	});

	function validate(): TMovementErrors {
		const next: TMovementErrors = {};
		const required = (label: string) => t('common:formError.required', { label });
		if (!accountId) next['movement-account'] = required(t('finance:cashBank.title'));
		if (!date) next['movement-date'] = required(t('finance:common.date'));
		if (toMinor(amount) <= 0) next['movement-amount'] = t('finance:form.positive', { label: t('finance:common.amount') });
		if (counterpartAccountId === NONE) next['movement-counterpart'] = required(t('finance:cashBank.counterpart'));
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
						<DialogTitle>{t('finance:cashBank.newMovement')}</DialogTitle>
						<DialogDescription>{t('finance:cashBank.movementHint')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />
					<Field data-invalid={errors['movement-account'] ? true : undefined}>
						<FieldLabel htmlFor='movement-account' required>
							{t('finance:cashBank.title')}
						</FieldLabel>
						<CashBankAccountCombobox
							id='movement-account'
							accounts={accounts}
							value={accountId}
							onChange={setAccountId}
							invalid={Boolean(errors['movement-account'])}
							required
						/>
						<FieldDescription>{t('finance:cashBank.glLinkRequired')}</FieldDescription>
						{errors['movement-account'] && <FieldError>{errors['movement-account']}</FieldError>}
					</Field>
					<Field data-invalid={errors['movement-date'] ? true : undefined}>
						<FieldLabel htmlFor='movement-date' required>
							{t('finance:common.date')}
						</FieldLabel>
						<DatePicker id='movement-date' value={date} onChange={setDate} />
						{errors['movement-date'] && <FieldError>{errors['movement-date']}</FieldError>}
					</Field>
					<Field>
						<FieldLabel htmlFor='movement-direction' required>
							{t('finance:common.direction')}
						</FieldLabel>
						<Select value={direction} onValueChange={(v: string | null) => setDirection(v === 'out' ? 'out' : 'in')}>
							<SelectTrigger id='movement-direction'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value='in'>{t('finance:cashBank.direction.in')}</SelectItem>
								<SelectItem value='out'>{t('finance:cashBank.direction.out')}</SelectItem>
							</SelectContent>
						</Select>
					</Field>
					<Field data-invalid={errors['movement-amount'] ? true : undefined}>
						<FieldLabel htmlFor='movement-amount' required>
							{t('finance:common.amount')}
						</FieldLabel>
						<MoneyInput id='movement-amount' aria-invalid={Boolean(errors['movement-amount'])} value={amount} onValueChange={setAmount} />
						{errors['movement-amount'] && <FieldError>{errors['movement-amount']}</FieldError>}
					</Field>
					<Field data-invalid={errors['movement-counterpart'] ? true : undefined}>
						<FieldLabel htmlFor='movement-counterpart' required>
							{t('finance:cashBank.counterpart')}
						</FieldLabel>
						<AccountCombobox
							id='movement-counterpart'
							value={counterpartAccountId === NONE ? null : counterpartAccountId}
							filter={POSTABLE_ACCOUNT_FILTER}
							exclude={isCashBankAccount}
							ariaLabel={t('finance:cashBank.counterpart')}
							onChange={(account) => setCounterpartAccountId(account?.id ?? NONE)}
						/>
						<FieldDescription>{t('finance:cashBank.counterpartHint')}</FieldDescription>
						{errors['movement-counterpart'] && <FieldError>{errors['movement-counterpart']}</FieldError>}
					</Field>
					<Field>
						<FieldLabel htmlFor='movement-description' optional>
							{t('finance:common.description')}
						</FieldLabel>
						<Input id='movement-description' value={description} onChange={(event) => setDescription(event.target.value)} />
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
