import { MoneyInput } from '@/components/money-input';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { recordGatewaySettlement, toMinor, type TCashBankAccount } from '@/lib/finance-api';
import { focusControl } from '@/lib/form-validation';
import { CashBankAccountCombobox } from './cash-bank-account-combobox';

/** Field errors of the dialog, by control id. */
type TSettlementErrors = Partial<
	Record<'settlement-account' | 'settlement-date' | 'settlement-gross' | 'settlement-fee' | 'settlement-reference', string>
>;

/**
 * Records a payment-gateway payout: net to a bank account, fee as an expense
 * (ERP-0139). P7-6 form pattern (U-7f, F21): `*` on required fields, Save
 * disabled only while saving, errors under each field, a refusal kept on the
 * dialog.
 */
export function GatewaySettlementDialog({ accounts, onClose }: { accounts: TCashBankAccount[]; onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const [accountId, setAccountId] = useState('');
	const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
	const [gross, setGross] = useState('');
	const [fee, setFee] = useState('');
	const [reference, setReference] = useState('');
	const [errors, setErrors] = useState<TSettlementErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const save = useMutation({
		mutationFn: () =>
			recordGatewaySettlement({
				cashBankAccountId: accountId,
				settlementDate: date,
				grossAmount: toMinor(gross),
				feeAmount: toMinor(fee),
				reference: reference.trim(),
			}),
		onSuccess: () => {
			toast.success(t('finance:gatewaySettlement.recorded'));
			void queryClient.invalidateQueries({ queryKey: ['cash-bank-accounts'] });
			void queryClient.invalidateQueries({ queryKey: ['cash-bank-transactions'] });
			onClose();
		},
		onError: (e: Error) => setFormMessage(e.message),
	});

	function validate(): TSettlementErrors {
		const next: TSettlementErrors = {};
		const required = (label: string) => t('common:formError.required', { label });
		if (!accountId) next['settlement-account'] = required(t('finance:cashBank.title'));
		if (!date) next['settlement-date'] = required(t('finance:common.date'));
		if (toMinor(gross) <= 0) next['settlement-gross'] = t('finance:form.positive', { label: t('finance:gatewaySettlement.gross') });
		else if (toMinor(fee) >= toMinor(gross)) next['settlement-fee'] = t('finance:gatewaySettlement.feeTooHigh');
		if (!reference.trim()) next['settlement-reference'] = required(t('finance:gatewaySettlement.reference'));
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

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
						<DialogTitle>{t('finance:gatewaySettlement.title')}</DialogTitle>
						<DialogDescription>{t('finance:gatewaySettlement.hint')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />
					<Field data-invalid={errors['settlement-account'] ? true : undefined}>
						<FieldLabel htmlFor='settlement-account' required>
							{t('finance:cashBank.title')}
						</FieldLabel>
						<CashBankAccountCombobox
							id='settlement-account'
							accounts={accounts}
							value={accountId}
							onChange={setAccountId}
							invalid={Boolean(errors['settlement-account'])}
							required
						/>
						{errors['settlement-account'] && <FieldError>{errors['settlement-account']}</FieldError>}
					</Field>
					<Field data-invalid={errors['settlement-date'] ? true : undefined}>
						<FieldLabel htmlFor='settlement-date' required>
							{t('finance:common.date')}
						</FieldLabel>
						<DatePicker id='settlement-date' value={date} onChange={setDate} />
						{errors['settlement-date'] && <FieldError>{errors['settlement-date']}</FieldError>}
					</Field>
					<div className='grid gap-3 sm:grid-cols-2'>
						<Field data-invalid={errors['settlement-gross'] ? true : undefined}>
							<FieldLabel htmlFor='settlement-gross' required>
								{t('finance:gatewaySettlement.gross')}
							</FieldLabel>
							<MoneyInput id='settlement-gross' aria-invalid={Boolean(errors['settlement-gross'])} value={gross} onValueChange={setGross} />
							{errors['settlement-gross'] && <FieldError>{errors['settlement-gross']}</FieldError>}
						</Field>
						<Field data-invalid={errors['settlement-fee'] ? true : undefined}>
							<FieldLabel htmlFor='settlement-fee' optional>
								{t('finance:gatewaySettlement.fee')}
							</FieldLabel>
							<MoneyInput id='settlement-fee' aria-invalid={Boolean(errors['settlement-fee'])} value={fee} onValueChange={setFee} />
							{errors['settlement-fee'] && <FieldError>{errors['settlement-fee']}</FieldError>}
						</Field>
					</div>
					<Field data-invalid={errors['settlement-reference'] ? true : undefined}>
						<FieldLabel htmlFor='settlement-reference' required>
							{t('finance:gatewaySettlement.reference')}
						</FieldLabel>
						<Input
							id='settlement-reference'
							aria-invalid={Boolean(errors['settlement-reference'])}
							value={reference}
							onChange={(event) => setReference(event.target.value)}
						/>
						{errors['settlement-reference'] && <FieldError>{errors['settlement-reference']}</FieldError>}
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
