import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Input } from '@ims-erp/ui/components/input';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { RequiredLegend } from '@/components/form/field-label';
import { FormField } from '@/components/form/form-field';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { formatIdr, todayBusinessDate } from '@/lib/format';
import {
	INVESTOR_KEY,
	payInvestorPayable,
	type TInvestorPaymentMethod,
	type TInvestorPayInput,
	type TPayableKind,
} from '@/lib/investor-api';

import { CashBankSelect, PaymentMethodSelect, useActionError } from './investor-shared';

/** What the dialog pays: kind, id, who and how much. */
export type TPayTarget = {
	kind: TPayableKind;
	id: string;
	/** Document code shown in the title (fund code, period code, loan + sequence). */
	code: string;
	investorName: string;
	/** Minor units; the server pays exactly this amount. */
	amount: number;
};

/** Validates the payout fields; returns the body when complete. */
export function payInputFrom(fields: {
	date: string;
	accountId: string;
	method: TInvestorPaymentMethod;
	reference: string;
}): { errors: { date: boolean; account: boolean }; input: TInvestorPayInput | null } {
	const errors = { date: fields.date === '', account: fields.accountId === '' };
	if (errors.date || errors.account) return { errors, input: null };
	return {
		errors,
		input: {
			paymentDate: fields.date,
			cashBankAccountId: fields.accountId,
			paymentMethod: fields.method,
			referenceNumber: fields.reference.trim() || null,
		},
	};
}

/**
 * "Bayar" for every investor payout (withdrawal, installment, profit-share
 * line, project settlement): finance picks the date, cash/bank account and
 * method, and the server records the payment through the payment module
 * (decision 6, pattern M09-18). The amount is fixed by the server.
 */
export function InvestorPayDialog({ target, onClose }: { target: TPayTarget; onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const [date, setDate] = useState(todayBusinessDate());
	const [accountId, setAccountId] = useState('');
	const [method, setMethod] = useState<TInvestorPaymentMethod>('bank_transfer');
	const [reference, setReference] = useState('');
	const [touched, setTouched] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const { errors, input } = payInputFrom({ date, accountId, method, reference });
	const required = (label: string) => t('common:formError.required', { label });

	const pay = useMutation({
		mutationFn: (body: TInvestorPayInput) => payInvestorPayable(target.kind, target.id, body),
		onSuccess: () => {
			toast.success(t('finance:investor.pay.done', { name: target.investorName, amount: formatIdr(target.amount) }));
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
			void queryClient.invalidateQueries({ queryKey: ['payments'] });
			void queryClient.invalidateQueries({ queryKey: ['cash-bank-accounts'] });
			onClose();
		},
		onError: (cause) => setMessage(actionError(cause)),
	});

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					className='flex flex-col gap-4'
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						setTouched(true);
						if (input) pay.mutate(input);
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:investor.pay.title', { code: target.code })}</DialogTitle>
						<DialogDescription>
							{t('finance:investor.pay.description', { name: target.investorName, amount: formatIdr(target.amount) })}
						</DialogDescription>
						<RequiredLegend />
					</DialogHeader>
					<FormErrorSummary items={[]} formMessage={message} />
					<FormField
						id='investor-pay-account'
						label={t('finance:investor.form.cashBank')}
						required
						description={t('finance:investor.pay.accountHelp')}
						error={touched && errors.account ? required(t('finance:investor.form.cashBank')) : null}
					>
						<CashBankSelect id='investor-pay-account' value={accountId} onChange={setAccountId} invalid={touched && errors.account} />
					</FormField>
					<div className='grid gap-4 sm:grid-cols-2'>
						<FormField
							id='investor-pay-date'
							label={t('finance:investor.pay.date')}
							required
							error={touched && errors.date ? required(t('finance:investor.pay.date')) : null}
						>
							<DatePicker id='investor-pay-date' value={date} max={todayBusinessDate()} onChange={setDate} />
						</FormField>
						<FormField id='investor-pay-method' label={t('finance:investor.pay.method')} required>
							<PaymentMethodSelect id='investor-pay-method' value={method} onChange={setMethod} />
						</FormField>
					</div>
					<FormField id='investor-pay-reference' label={t('finance:investor.pay.reference')} optional description={t('finance:investor.pay.referenceHelp')}>
						<Input id='investor-pay-reference' maxLength={100} value={reference} onChange={(event) => setReference(event.target.value)} />
					</FormField>
					<p className='text-muted-foreground text-xs'>{t('finance:investor.pay.effect')}</p>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={pay.isPending}>
							{pay.isPending ? t('finance:investor.pay.paying') : t('finance:investor.pay.submit', { amount: formatIdr(target.amount) })}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
