import { MoneyInput } from '@/components/money-input';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { SupplierCombobox } from '@/components/procurement/supplier-combobox';
import { toast } from '@/components/toast';
import { createBill, toMinor } from '@/lib/finance-api';
import { focusControl } from '@/lib/form-validation';
import { AccountCombobox } from './account-combobox';
import { EXPENSE_ACCOUNT_FILTER } from './account-picker';

/** Field errors of the bill dialog, by control id. */
type TBillErrors = Partial<Record<'bill-supplier' | 'bill-date' | 'bill-subtotal', string>>;

/**
 * Creates a draft supplier bill (F5, F36); recording it posts the payable
 * later.
 *
 * @remarks
 * P7-6 form pattern: one searchable supplier picker, `*` on required fields,
 * the named action ("Create draft bill") never disabled for empty fields,
 * errors worded under each field and summed up at the top, a server refusal
 * kept on the dialog. The manual bill API has no supplier invoice number
 * field (only the bill-from-order API has one), so this dialog has none.
 */
export function BillFormDialog({ onClose }: { onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const [supplierCompanyId, setSupplierCompanyId] = useState('');
	const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [dueDate, setDueDate] = useState('');
	const [subtotal, setSubtotal] = useState('');
	const [taxTotal, setTaxTotal] = useState('');
	const [expenseAccountId, setExpenseAccountId] = useState<string | null>(null);
	const [errors, setErrors] = useState<TBillErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const create = useMutation({
		mutationFn: () =>
			createBill({
				supplierCompanyId,
				billDate,
				dueDate: dueDate || null,
				subtotal: toMinor(subtotal),
				taxTotal: toMinor(taxTotal),
				expenseAccountId,
			}),
		onSuccess: () => {
			toast.success(t('finance:bills.created'));
			void queryClient.invalidateQueries({ queryKey: ['bills'] });
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	function validate(): TBillErrors {
		const next: TBillErrors = {};
		if (!supplierCompanyId) next['bill-supplier'] = t('common:formError.required', { label: t('finance:aging.party.supplier') });
		if (!billDate) next['bill-date'] = t('common:formError.required', { label: t('finance:bills.billDate') });
		if (toMinor(subtotal) <= 0) next['bill-subtotal'] = t('common:formError.required', { label: t('finance:bills.subtotal') });
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<FormDialog
			open
			onOpenChange={(open) => !open && onClose()}
			title={t('finance:bills.create')}
			description={t('finance:bills.createDescription')}
			className='sm:max-w-lg'
		>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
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
				<RequiredLegend />
				<FormErrorSummary items={summary} formMessage={formMessage} />
				<Field data-invalid={errors['bill-supplier'] ? true : undefined}>
					<FieldLabel htmlFor='bill-supplier' required>
						{t('finance:aging.party.supplier')}
					</FieldLabel>
					<SupplierCombobox id='bill-supplier' value={supplierCompanyId} invalid={Boolean(errors['bill-supplier'])} onChange={setSupplierCompanyId} />
					{errors['bill-supplier'] && <FieldError>{errors['bill-supplier']}</FieldError>}
				</Field>
				<div className='grid gap-3 sm:grid-cols-2'>
					<Field data-invalid={errors['bill-date'] ? true : undefined}>
						<FieldLabel htmlFor='bill-date' required>
							{t('finance:bills.billDate')}
						</FieldLabel>
						<DatePicker id='bill-date' required value={billDate} onChange={setBillDate} />
						{errors['bill-date'] && <FieldError>{errors['bill-date']}</FieldError>}
					</Field>
					<Field>
						<FieldLabel htmlFor='bill-due' optional>
							{t('finance:bills.dueDate')}
						</FieldLabel>
						<DatePicker id='bill-due' min={billDate} value={dueDate} onChange={setDueDate} />
					</Field>
					<Field data-invalid={errors['bill-subtotal'] ? true : undefined}>
						<FieldLabel htmlFor='bill-subtotal' required>
							{t('finance:bills.subtotal')}
						</FieldLabel>
						<MoneyInput id='bill-subtotal' aria-invalid={Boolean(errors['bill-subtotal'])} value={subtotal} onValueChange={setSubtotal} />
						{errors['bill-subtotal'] && <FieldError>{errors['bill-subtotal']}</FieldError>}
					</Field>
					<Field>
						<FieldLabel htmlFor='bill-tax' optional>
							{t('finance:bills.tax')}
						</FieldLabel>
						<MoneyInput id='bill-tax' value={taxTotal} onValueChange={setTaxTotal} />
					</Field>
				</div>
				<Field>
					<FieldLabel htmlFor='bill-expense-account' optional>
						{t('finance:bills.expenseAccount')}
					</FieldLabel>
					<AccountCombobox
						id='bill-expense-account'
						value={expenseAccountId}
						filter={EXPENSE_ACCOUNT_FILTER}
						placeholder={t('finance:bills.expenseAccountDefault')}
						clearable
						onChange={(account) => setExpenseAccountId(account?.id ?? null)}
					/>
					<FieldDescription>{t('finance:bills.expenseAccountHint')}</FieldDescription>
				</Field>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={create.isPending}>
						{create.isPending ? t('finance:common.creating') : t('finance:bills.fromOrder.create')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
