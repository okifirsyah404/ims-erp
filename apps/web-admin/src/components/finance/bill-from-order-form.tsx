import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { OptionCombobox } from '@/components/form/option-combobox';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { toast } from '@/components/toast';
import { billableOrdersQueryOptions, createBillFromOrder } from '@/lib/finance-api';
import { formatIdr, formatNumber, todayBusinessDate } from '@/lib/format';
import { AccountCombobox } from './account-combobox';
import { EXPENSE_ACCOUNT_FILTER } from './account-picker';

/**
 * Drafts a supplier bill from a purchase order (ERP-0012): pick the order,
 * match the supplier's invoice, and bill what was received and not billed
 * yet. Prices and VAT come from the order; the server refuses more than is
 * billable.
 *
 * @remarks
 * P7-6 form pattern (F36): one searchable order picker, `*` on required
 * fields, the named action never disabled for empty fields, errors worded
 * under each field, a server refusal kept on the form.
 */
export function BillFromOrderForm({ onDone }: { onDone: () => void }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const orders = useQuery(billableOrdersQueryOptions());
	const [orderId, setOrderId] = useState('');
	const [invoiceNumber, setInvoiceNumber] = useState('');
	const [billDate, setBillDate] = useState(todayBusinessDate());
	const [dueDate, setDueDate] = useState('');
	const [expenseAccountId, setExpenseAccountId] = useState<string | null>(null);
	const [quantities, setQuantities] = useState<Record<string, string>>({});
	const [busy, setBusy] = useState(false);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const order = orders.data?.find((row) => row.id === orderId);
	const language = i18n.language === 'en' ? 'en-GB' : 'id-ID';
	const chosen = order ? order.lines.filter((line) => Number(quantities[line.id] ?? 0) > 0) : [];
	const orderOptions = useMemo(
		() => (orders.data ?? []).map((row) => ({ id: row.id, label: `${row.code ?? ''} — ${row.supplierName}`, hint: row.subject })),
		[orders.data],
	);
	const firstLine = order?.lines.find((line) => Number(line.quantityBillable) > 0);

	function validate(): TFormErrors {
		const next: TFormErrors = {};
		if (!order) next['bill-po'] = t('common:formError.required', { label: t('finance:bills.fromOrder.order') });
		if (!invoiceNumber.trim()) next['bill-invoice'] = t('common:formError.required', { label: t('finance:bills.fromOrder.invoiceNumber') });
		if (!billDate) next['bill-date'] = t('common:formError.required', { label: t('finance:bills.billDate') });
		if (order && chosen.length === 0) {
			if (firstLine) next[`bill-qty-${firstLine.id}`] = t('common:formError.required', { label: t('finance:bills.fromOrder.quantity') });
			else next['bill-po'] = t('finance:bills.fromOrder.nothingBillable');
		}
		return next;
	}

	return (
		<form
			noValidate
			className='flex flex-col gap-4 rounded-md border p-4'
			onSubmit={async (event) => {
				event.preventDefault();
				setFormMessage(null);
				if (!acceptOrFocus(validate(), setErrors) || !order) return;
				setBusy(true);
				try {
					await createBillFromOrder({
						purchaseOrderId: order.id,
						supplierInvoiceNumber: invoiceNumber.trim(),
						billDate,
						dueDate: dueDate || null,
						expenseAccountId,
						lines: chosen.map((line) => ({ purchaseOrderItemId: line.id, quantity: quantities[line.id]! })),
					});
					toast.success(t('finance:bills.created'));
					await queryClient.invalidateQueries({ queryKey: ['bills'] });
					onDone();
				} catch (cause) {
					setFormMessage(causeMessage(cause, t('common:error.failed')));
				} finally {
					setBusy(false);
				}
			}}
		>
			<RequiredLegend />
			<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
			<FieldGroup className='grid gap-4 sm:grid-cols-2'>
				<Field className='sm:col-span-2' data-invalid={errors['bill-po'] ? true : undefined}>
					<FieldLabel htmlFor='bill-po' required>
						{t('finance:bills.fromOrder.order')}
					</FieldLabel>
					<OptionCombobox
						id='bill-po'
						required
						options={orderOptions}
						value={orderId}
						invalid={Boolean(errors['bill-po'])}
						placeholder={t('finance:bills.fromOrder.pickOrder')}
						onChange={(next) => {
							setOrderId(next);
							const picked = orders.data?.find((row) => row.id === next);
							setQuantities(Object.fromEntries((picked?.lines ?? []).map((line) => [line.id, String(Number(line.quantityBillable))])));
						}}
					/>
					{orders.data?.length === 0 && <FieldDescription>{t('finance:bills.fromOrder.noOrders')}</FieldDescription>}
					{errors['bill-po'] && <FieldError>{errors['bill-po']}</FieldError>}
				</Field>
				<Field data-invalid={errors['bill-invoice'] ? true : undefined}>
					<FieldLabel htmlFor='bill-invoice' required>
						{t('finance:bills.fromOrder.invoiceNumber')}
					</FieldLabel>
					<Input
						id='bill-invoice'
						maxLength={100}
						aria-invalid={Boolean(errors['bill-invoice'])}
						value={invoiceNumber}
						onChange={(event) => setInvoiceNumber(event.target.value)}
					/>
					{errors['bill-invoice'] && <FieldError>{errors['bill-invoice']}</FieldError>}
				</Field>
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
				<Field>
					<FieldLabel htmlFor='bill-po-expense-account' optional>
						{t('finance:bills.expenseAccount')}
					</FieldLabel>
					<AccountCombobox
						id='bill-po-expense-account'
						value={expenseAccountId}
						filter={EXPENSE_ACCOUNT_FILTER}
						placeholder={t('finance:bills.expenseAccountDefault')}
						clearable
						onChange={(account) => setExpenseAccountId(account?.id ?? null)}
					/>
					<FieldDescription>{t('finance:bills.expenseAccountHint')}</FieldDescription>
				</Field>
			</FieldGroup>

			{order && (
				<div className='flex flex-col gap-3'>
					<p className='text-sm text-muted-foreground'>{t(`finance:bills.fromOrder.vat.${order.vatMode}`)}</p>
					{order.lines.map((line) => {
						const qtyId = `bill-qty-${line.id}`;
						return (
							<div key={line.id} className='grid items-end gap-3 rounded-md border p-3 sm:grid-cols-3'>
								<div className='text-sm sm:col-span-2'>
									<div className='font-medium'>{line.name}</div>
									<div className='text-muted-foreground'>
										{line.sku} · {formatIdr(line.unitPrice)} / {line.unit} ·{' '}
										{t('finance:bills.fromOrder.billable', {
											billable: formatNumber(line.quantityBillable, language),
											received: formatNumber(line.quantityReceived, language),
										})}
										{line.isStock ? ` · ${t('finance:bills.fromOrder.stock')}` : ''}
									</div>
								</div>
								<Field data-invalid={errors[qtyId] ? true : undefined}>
									<FieldLabel htmlFor={qtyId}>{t('finance:bills.fromOrder.quantity')}</FieldLabel>
									<Input
										id={qtyId}
										type='number'
										min='0'
										max={line.quantityBillable}
										step='0.001'
										inputMode='decimal'
										aria-invalid={Boolean(errors[qtyId])}
										value={quantities[line.id] ?? ''}
										disabled={Number(line.quantityBillable) === 0}
										onChange={(event) => setQuantities((current) => ({ ...current, [line.id]: event.target.value }))}
									/>
									{errors[qtyId] && <FieldError>{errors[qtyId]}</FieldError>}
								</Field>
							</div>
						);
					})}
				</div>
			)}

			<div className='flex justify-end gap-2'>
				<Button type='button' variant='outline' onClick={onDone}>
					{t('common:action.cancel')}
				</Button>
				<Button type='submit' disabled={busy}>
					{t('finance:bills.fromOrder.create')}
				</Button>
			</div>
		</form>
	);
}
