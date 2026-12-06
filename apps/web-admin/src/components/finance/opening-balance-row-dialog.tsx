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
import { addOpeningBalanceRow, toMinor } from '@/lib/finance-api';
import { focusControl } from '@/lib/form-validation';
import { AccountCombobox } from './account-combobox';
import { POSTABLE_ACCOUNT_FILTER } from './account-picker';

const NONE = 'none';

/** Field errors of the dialog, by control id. */
type TOpeningRowErrors = Partial<Record<'opening-account' | 'opening-as-of' | 'opening-debit', string>>;

/**
 * Adds one draft opening-balance row (M09 F3).
 *
 * @remarks
 * Only postable, active accounts are offered — the batch posts as one journal
 * entry, so a non-postable account would fail at posting time. Debit and credit
 * are separate inputs because an opening balance is a single-sided figure: the
 * form says so before typing and Save asks for exactly one of them (U-7f, F25).
 * P7-6 form pattern: `*` on required fields, Save disabled only while saving,
 * a refusal kept on the dialog.
 */
export function OpeningBalanceRowDialog({ onClose }: { onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const [accountId, setAccountId] = useState(NONE);
	const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [debit, setDebit] = useState('');
	const [credit, setCredit] = useState('');
	const [errors, setErrors] = useState<TOpeningRowErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const save = useMutation({
		mutationFn: () =>
			addOpeningBalanceRow({
				accountId,
				asOfDate,
				debitBalance: toMinor(debit),
				creditBalance: toMinor(credit),
			}),
		onSuccess: () => {
			toast.success(t('finance:opening.addRowDone'));
			void queryClient.invalidateQueries({ queryKey: ['opening-balances'] });
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	function validate(): TOpeningRowErrors {
		const next: TOpeningRowErrors = {};
		const debitMinor = toMinor(debit);
		const creditMinor = toMinor(credit);
		if (accountId === NONE) next['opening-account'] = t('common:formError.required', { label: t('finance:opening.account') });
		if (!asOfDate) next['opening-as-of'] = t('common:formError.required', { label: t('finance:opening.asOf') });
		if (debitMinor <= 0 && creditMinor <= 0) next['opening-debit'] = t('finance:opening.amountRequired');
		else if (debitMinor > 0 && creditMinor > 0) next['opening-debit'] = t('finance:opening.oneSideOnly');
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
						<DialogTitle>{t('finance:opening.addRow')}</DialogTitle>
						<DialogDescription>{t('finance:opening.description')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />
					<Field data-invalid={errors['opening-account'] ? true : undefined}>
						<FieldLabel htmlFor='opening-account' required>
							{t('finance:opening.account')}
						</FieldLabel>
						<AccountCombobox
							id='opening-account'
							value={accountId === NONE ? null : accountId}
							filter={POSTABLE_ACCOUNT_FILTER}
							ariaLabel={t('finance:opening.account')}
							onChange={(account) => setAccountId(account?.id ?? NONE)}
						/>
						<FieldDescription>{t('finance:accountPicker.hintPostable')}</FieldDescription>
						{errors['opening-account'] && <FieldError>{errors['opening-account']}</FieldError>}
					</Field>
					<Field data-invalid={errors['opening-as-of'] ? true : undefined}>
						<FieldLabel htmlFor='opening-as-of' required>
							{t('finance:opening.asOf')}
						</FieldLabel>
						<DatePicker id='opening-as-of' value={asOfDate} onChange={setAsOfDate} />
						{errors['opening-as-of'] && <FieldError>{errors['opening-as-of']}</FieldError>}
					</Field>
					<fieldset className='flex flex-col gap-2'>
						<legend className='text-sm font-medium'>
							{t('finance:opening.amount')}
							<span className='text-destructive' aria-hidden>
								{' '}
								*
							</span>
						</legend>
						<p className='text-muted-foreground text-sm'>{t('finance:opening.sideHint')}</p>
						<div className='grid gap-3 sm:grid-cols-2'>
							<Field data-invalid={errors['opening-debit'] ? true : undefined}>
								<FieldLabel htmlFor='opening-debit'>{t('finance:opening.debit')}</FieldLabel>
								<MoneyInput
									id='opening-debit'
									aria-invalid={Boolean(errors['opening-debit'])}
									value={debit}
									onValueChange={setDebit}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor='opening-credit'>{t('finance:opening.credit')}</FieldLabel>
								<MoneyInput id='opening-credit' value={credit} onValueChange={setCredit} />
							</Field>
						</div>
						{errors['opening-debit'] && <FieldError>{errors['opening-debit']}</FieldError>}
					</fieldset>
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
