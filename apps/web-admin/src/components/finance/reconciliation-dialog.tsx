import { MoneyInput } from '@/components/money-input';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import {
	createReconciliation,
	toMinor,
	type TCashBankAccount,
} from '@/lib/finance-api';
import { focusControl } from '@/lib/form-validation';
import { CashBankAccountCombobox } from './cash-bank-account-combobox';

/** Field errors of the dialog, by control id. */
type TReconciliationErrors = Partial<Record<'recon-account' | 'recon-date' | 'recon-balance', string>>;

/**
 * Opens a bank reconciliation for one cash/bank account and statement
 * balance. P7-6 form pattern (U-7f, F35): a searchable account picker whose
 * empty state reads as a prompt (not a chosen value), `*` on required
 * fields, Save disabled only while saving, a refusal kept on the dialog.
 */
export function ReconciliationDialog({
	accounts,
	onClose,
}: {
	accounts: TCashBankAccount[];
	onClose: () => void;
}) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const [accountId, setAccountId] = useState('');
	const [reconciliationDate, setReconciliationDate] = useState(
		() => new Date().toISOString().slice(0, 10),
	);
	const [statementBalance, setStatementBalance] = useState('');
	const [errors, setErrors] = useState<TReconciliationErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const create = useMutation({
		mutationFn: () =>
			createReconciliation({
				cashBankAccountId: accountId,
				reconciliationDate,
				statementBalance: toMinor(statementBalance),
			}),
		onSuccess: () => {
			toast.success(t('finance:reconciliation.created'));
			void queryClient.invalidateQueries({ queryKey: ['reconciliations'] });
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	function validate(): TReconciliationErrors {
		const next: TReconciliationErrors = {};
		const required = (label: string) => t('common:formError.required', { label });
		if (!accountId) next['recon-account'] = required(t('finance:reconciliation.cashAccount'));
		if (!reconciliationDate) next['recon-date'] = required(t('finance:common.date'));
		if (!statementBalance.trim()) next['recon-balance'] = required(t('finance:reconciliation.statementBalance'));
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
						create.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:reconciliation.create')}</DialogTitle>
						<DialogDescription>{t('finance:reconciliation.description')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />
					<Field data-invalid={errors['recon-account'] ? true : undefined}>
						<FieldLabel htmlFor='recon-account' required>
							{t('finance:reconciliation.cashAccount')}
						</FieldLabel>
						<CashBankAccountCombobox
							id='recon-account'
							accounts={accounts}
							value={accountId}
							onChange={setAccountId}
							activeOnly={false}
							invalid={Boolean(errors['recon-account'])}
							required
						/>
						{errors['recon-account'] && <FieldError>{errors['recon-account']}</FieldError>}
					</Field>
					<Field data-invalid={errors['recon-date'] ? true : undefined}>
						<FieldLabel htmlFor='recon-date' required>
							{t('finance:common.date')}
						</FieldLabel>
						<DatePicker id='recon-date' value={reconciliationDate} onChange={setReconciliationDate} />
						{errors['recon-date'] && <FieldError>{errors['recon-date']}</FieldError>}
					</Field>
					<Field data-invalid={errors['recon-balance'] ? true : undefined}>
						<FieldLabel htmlFor='recon-balance' required>
							{t('finance:reconciliation.statementBalance')}
						</FieldLabel>
						<MoneyInput
							id='recon-balance'
							aria-invalid={Boolean(errors['recon-balance'])}
							value={statementBalance}
							onValueChange={setStatementBalance}
						/>
						<FieldDescription>{t('finance:reconciliation.statementBalanceHint')}</FieldDescription>
						{errors['recon-balance'] && <FieldError>{errors['recon-balance']}</FieldError>}
					</Field>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={create.isPending}>
							{create.isPending ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
