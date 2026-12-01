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
import { FieldLabel } from '@/components/form/field-label';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { postCashBankTransfer, toMinor, type TCashBankAccount } from '@/lib/finance-api';
import { formatAmount } from '@/lib/format';

const NONE = 'none';

/**
 * Moves funds between two cash/bank accounts (M09-15): cash deposit to the
 * bank, cash withdrawal, petty-cash top-up. The server writes one journal and
 * a movement on each account.
 */
export function CashTransferDialog({ accounts, onClose }: { accounts: TCashBankAccount[]; onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const [fromId, setFromId] = useState(NONE);
	const [toId, setToId] = useState(NONE);
	const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [amount, setAmount] = useState('');
	const [description, setDescription] = useState('');
	const [reference, setReference] = useState('');

	const active = accounts.filter((account) => account.isActive);
	const from = active.find((account) => account.id === fromId) ?? null;
	const amountMinor = amount === '' ? 0 : toMinor(amount);
	const sameAccount = fromId !== NONE && fromId === toId;
	const insufficient = from !== null && amountMinor > from.currentBalance;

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
		onError: (e: Error) => toast.error(e.message),
	});

	const valid =
		fromId !== NONE && toId !== NONE && !sameAccount && amountMinor > 0 && !insufficient && date !== '';

	const accountOptions = (exclude: string) =>
		active
			.filter((account) => account.id !== exclude)
			.map((account) => (
				<SelectItem key={account.id} value={account.id}>
					{account.code} — {account.name}
				</SelectItem>
			));

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-md'>
				<form
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (valid) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:cashTransfer.title')}</DialogTitle>
						<DialogDescription>{t('finance:cashTransfer.description')}</DialogDescription>
					</DialogHeader>
					<Field>
						<FieldLabel htmlFor='transfer-from'>{t('finance:cashTransfer.from')}</FieldLabel>
						<Select value={fromId} onValueChange={(v: string | null) => setFromId(v ?? NONE)}>
							<SelectTrigger id='transfer-from'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={NONE}>{t('finance:cashTransfer.selectAccount')}</SelectItem>
								{accountOptions(NONE)}
							</SelectContent>
						</Select>
						<FieldDescription>
							{t('finance:cashTransfer.fromHint')}
							{from ? ` ${t('finance:cashTransfer.fromBalance', { balance: formatAmount(from.currentBalance) })}` : null}
						</FieldDescription>
					</Field>
					<Field data-invalid={sameAccount || undefined}>
						<FieldLabel htmlFor='transfer-to'>{t('finance:cashTransfer.to')}</FieldLabel>
						<Select value={toId} onValueChange={(v: string | null) => setToId(v ?? NONE)}>
							<SelectTrigger id='transfer-to' aria-invalid={sameAccount || undefined}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={NONE}>{t('finance:cashTransfer.selectAccount')}</SelectItem>
								{accountOptions(fromId)}
							</SelectContent>
						</Select>
						<FieldDescription>{t('finance:cashTransfer.toHint')}</FieldDescription>
						{sameAccount ? <FieldError>{t('finance:cashTransfer.sameAccount')}</FieldError> : null}
					</Field>
					<Field>
						<FieldLabel htmlFor='transfer-date'>{t('finance:common.date')}</FieldLabel>
						<DatePicker value={date} onChange={setDate} />
						<FieldDescription>{t('finance:cashTransfer.dateHint')}</FieldDescription>
					</Field>
					<Field data-invalid={insufficient || undefined}>
						<FieldLabel htmlFor='transfer-amount'>{t('finance:common.amount')}</FieldLabel>
						<MoneyInput id='transfer-amount' value={amount} onValueChange={setAmount} />
						<FieldDescription>{t('finance:cashTransfer.amountHint')}</FieldDescription>
						{insufficient ? <FieldError>{t('finance:cashTransfer.insufficient')}</FieldError> : null}
					</Field>
					<Field>
						<FieldLabel htmlFor='transfer-description'>{t('finance:common.description')}</FieldLabel>
						<Input
							id='transfer-description'
							value={description}
							maxLength={500}
							onChange={(event) => setDescription(event.target.value)}
						/>
						<FieldDescription>{t('finance:cashTransfer.descriptionHint')}</FieldDescription>
					</Field>
					<Field>
						<FieldLabel htmlFor='transfer-reference'>{t('finance:cashTransfer.reference')}</FieldLabel>
						<Input
							id='transfer-reference'
							value={reference}
							maxLength={100}
							onChange={(event) => setReference(event.target.value)}
						/>
						<FieldDescription>{t('finance:cashTransfer.referenceHint')}</FieldDescription>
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
