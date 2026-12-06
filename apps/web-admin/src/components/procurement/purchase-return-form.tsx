import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { formatBusinessDate, formatNumber, todayBusinessDate } from '@/lib/format';
import {
	createPurchaseReturn,
	returnableReceiptsQueryOptions,
	type TPurchaseReturnDetail,
	type TPurchaseReturnInput,
	type TReturnableReceipt,
} from '@/lib/purchase-return-api';
import { FormDialog } from '@/components/form/form-dialog';
import { toast } from '@/components/toast';

type TLineDraft = { quantity: string; serials: string[] };

/**
 * The receipts a return can be made from. When editing, the return's own
 * lines are added back: the server counts them as taken while the draft
 * exists, so without this the draft could not keep its own quantities.
 */
function withOwnLines(receipts: TReturnableReceipt[], initial?: TPurchaseReturnDetail): TReturnableReceipt[] {
	if (!initial) return receipts;
	const base = receipts.find((receipt) => receipt.id === initial.goodsReceiptId);
	const merged: TReturnableReceipt = base
		? { ...base, items: base.items.map((item) => ({ ...item, serialNumbers: [...item.serialNumbers] })) }
		: {
				id: initial.goodsReceiptId,
				code: initial.goodsReceiptCode,
				receiptDate: '',
				purchaseOrderId: initial.purchaseOrderId,
				purchaseOrderCode: initial.purchaseOrderCode,
				supplierName: initial.supplierName,
				items: [],
			};
	for (const line of initial.items) {
		const found = merged.items.find((item) => item.id === line.goodsReceiptItemId);
		if (found) {
			found.returnableQuantity = (Number(found.returnableQuantity) + Number(line.quantity)).toFixed(3);
			found.serialNumbers = [...found.serialNumbers, ...(line.serialNumbers ?? [])].sort();
		} else {
			merged.items.push({
				id: line.goodsReceiptItemId,
				productId: line.productId,
				sku: line.sku,
				name: line.name,
				unit: line.unit,
				quantity: line.quantity,
				returnableQuantity: line.quantity,
				serialNumbers: line.serialNumbers ?? [],
				isSerialized: line.serialNumbers !== null,
			});
		}
	}
	return [merged, ...receipts.filter((receipt) => receipt.id !== initial.goodsReceiptId)];
}

/**
 * Create or edit a draft purchase return (ERP-0068).
 *
 * @remarks
 * P7-6 form pattern (U-7b): Save stays enabled and the form checks itself;
 * `onSubmit` rejects with the server error, which stays on the form.
 */
export function PurchaseReturnForm({
	receipts,
	loading = false,
	initial,
	initialReceiptId,
	onSubmit,
	onCancel,
}: {
	receipts: TReturnableReceipt[];
	/** The receipt list is still loading: no "nothing to return" message yet (F86). */
	loading?: boolean;
	initial?: TPurchaseReturnDetail;
	initialReceiptId?: string;
	onSubmit: (input: TPurchaseReturnInput) => Promise<void>;
	/** Close the dialog; falls back to the list page outside a dialog. */
	onCancel?: () => void;
}) {
	const { t, i18n } = useTranslation(['procurement', 'common']);
	const navigate = useNavigate();
	const options = useMemo(() => withOwnLines(receipts, initial), [receipts, initial]);
	const [receiptId, setReceiptId] = useState(initial?.goodsReceiptId ?? initialReceiptId ?? '');
	const [returnDate, setReturnDate] = useState(initial?.returnDate ?? todayBusinessDate());
	const [reason, setReason] = useState(initial?.reason ?? '');
	const [notes, setNotes] = useState(initial?.notes ?? '');
	const [lines, setLines] = useState<Record<string, TLineDraft>>(() =>
		Object.fromEntries(
			(initial?.items ?? []).map((item) => [item.goodsReceiptItemId, { quantity: String(Number(item.quantity)), serials: item.serialNumbers ?? [] }]),
		),
	);
	const [submitting, setSubmitting] = useState(false);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const language = i18n.language === 'en' ? 'en-GB' : 'id-ID';

	const receipt = options.find((row) => row.id === receiptId);
	// U-4: a goods receipt by its number, order and supplier; undefined while the list loads.
	const receiptLabel = (id: string) => {
		const row = options.find((option) => option.id === id);
		return row ? `${row.code} — ${row.purchaseOrderCode ?? '—'} — ${row.supplierName}` : undefined;
	};
	const draft = (id: string): TLineDraft => lines[id] ?? { quantity: '', serials: [] };
	const setLine = (id: string, patch: Partial<TLineDraft>) => setLines((current) => ({ ...current, [id]: { ...draft(id), ...patch } }));
	const quantityOf = (item: TReturnableReceipt['items'][number]) =>
		item.isSerialized ? draft(item.id).serials.length : Number(draft(item.id).quantity);
	const chosen = receipt ? receipt.items.filter((item) => quantityOf(item) > 0) : [];
	// F86: a receipt opened from its page but with nothing left to return says so.
	const pickedMissing = !loading && Boolean(receiptId) && !receipt;

	function validate(): TFormErrors {
		const required = (label: string) => t('common:formError.required', { label });
		const next: TFormErrors = {};
		if (!receipt) next['rt-receipt'] = pickedMissing ? t('procurement:returns.receiptNotReturnable') : required(t('procurement:receipt.code'));
		if (!returnDate) next['rt-date'] = required(t('procurement:return.date'));
		if (!reason.trim()) next['rt-reason'] = required(t('procurement:return.reason'));
		if (!receipt) return next;
		for (const item of receipt.items) {
			if (item.isSerialized) continue;
			const quantity = Number(draft(item.id).quantity || '0');
			const label = `${item.name}: ${t('procurement:return.quantity')}`;
			if (quantity < 0) next[`rt-qty-${item.id}`] = t('common:formError.notNegative', { label });
			else if (quantity > Number(item.returnableQuantity))
				next[`rt-qty-${item.id}`] = t('common:formError.exceedsRemaining', {
					label,
					remaining: `${formatNumber(item.returnableQuantity, language)} ${item.unit}`,
				});
		}
		if (chosen.length === 0 && receipt.items.length > 0) {
			const first = receipt.items[0]!;
			const id = first.isSerialized ? `serial-${first.id}-${first.serialNumbers[0] ?? ''}` : `rt-qty-${first.id}`;
			next[id] ??= t('procurement:returns.nothingChosen');
		}
		return next;
	}
	const fieldError = (id: string) => errors[id] && <FieldError>{errors[id]}</FieldError>;
	const invalid = (id: string) => (errors[id] ? true : undefined);

	return (
		<form
			noValidate
			className='flex flex-col gap-6'
			onSubmit={async (event) => {
				event.preventDefault();
				setFormMessage(null);
				if (!acceptOrFocus(validate(), setErrors) || !receipt) return;
				setSubmitting(true);
				try {
					await onSubmit({
						goodsReceiptId: receipt.id,
						returnDate,
						reason: reason.trim(),
						notes: notes.trim() || null,
						lines: chosen.map((item) => ({
							goodsReceiptItemId: item.id,
							quantity: String(quantityOf(item)),
							serialNumbers: item.isSerialized ? draft(item.id).serials : null,
						})),
					});
				} catch (cause) {
					setFormMessage(causeMessage(cause, t('common:error.failed')));
				} finally {
					setSubmitting(false);
				}
			}}
		>
			<RequiredLegend />
			<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
			<Card>
				<CardHeader>
					<CardTitle>{t('procurement:returns.source')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup className='grid gap-4 sm:grid-cols-2'>
						<Field className='sm:col-span-2' data-invalid={invalid('rt-receipt')}>
							<FieldLabel htmlFor='rt-receipt' required>
								{t('procurement:receipt.code')}
							</FieldLabel>
							<Select
								disabled={!!initial}
								value={receiptId || 'none'}
								onValueChange={(value: string | null) => {
									setReceiptId(value === 'none' || value == null ? '' : value);
									setLines({});
								}}
							>
								<SelectTrigger id='rt-receipt' className='w-full' aria-invalid={invalid('rt-receipt')}>
									{/* U-4: the trigger shows the goods receipt number, never its UUID. */}
									<SelectValue>
										{(value: string) =>
											value === 'none'
												? t('procurement:returns.pickReceipt')
												: (receiptLabel(value) ?? t('procurement:returns.pickReceipt'))
										}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='none'>{t('procurement:returns.pickReceipt')}</SelectItem>
									{options.map((row) => (
										<SelectItem key={row.id} value={row.id}>
											{row.code} — {row.purchaseOrderCode ?? '—'} — {row.supplierName}
											{row.receiptDate ? ` — ${formatBusinessDate(row.receiptDate, i18n.language)}` : ''}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							{errors['rt-receipt']
								? fieldError('rt-receipt')
								: !loading &&
									(pickedMissing ? (
										<FieldDescription>{t('procurement:returns.receiptNotReturnable')}</FieldDescription>
									) : (
										options.length === 0 && <FieldDescription>{t('procurement:returns.noReceipts')}</FieldDescription>
									))}
						</Field>
						<Field data-invalid={invalid('rt-date')}>
							<FieldLabel htmlFor='rt-date' required>
								{t('procurement:return.date')}
							</FieldLabel>
							<DatePicker id='rt-date' required value={returnDate} onChange={setReturnDate} />
							{fieldError('rt-date')}
						</Field>
						<Field className='sm:col-span-2' data-invalid={invalid('rt-reason')}>
							<FieldLabel htmlFor='rt-reason' required>
								{t('procurement:return.reason')}
							</FieldLabel>
							<Textarea
								id='rt-reason'
								rows={2}
								maxLength={2000}
								aria-invalid={invalid('rt-reason')}
								value={reason}
								onChange={(event) => setReason(event.target.value)}
							/>
							{errors['rt-reason'] ? fieldError('rt-reason') : <FieldDescription>{t('procurement:returns.reasonHint')}</FieldDescription>}
						</Field>
					</FieldGroup>
				</CardContent>
			</Card>

			{receipt && (
				<Card>
					<CardHeader>
						<CardTitle>{t('procurement:returns.lines')}</CardTitle>
					</CardHeader>
					<CardContent className='flex flex-col gap-4'>
						{receipt.items.map((item) => (
							<div key={item.id} className='grid gap-3 rounded-md border p-3 sm:grid-cols-3'>
								<div className='text-sm sm:col-span-3'>
									<span className='font-medium'>{item.name}</span>
									<span className='text-muted-foreground'>
										{' '}
										· {item.sku} ·{' '}
										{t('procurement:returns.returnable', {
											quantity: formatNumber(item.returnableQuantity, language),
											unit: item.unit,
										})}
									</span>
								</div>
								{item.isSerialized ? (
									<Field className='sm:col-span-3'>
										<FieldLabel>{t('procurement:receipt.serialNumbers')}</FieldLabel>
										<div className='flex flex-wrap gap-4'>
											{item.serialNumbers.map((serial) => (
												<Field key={serial} orientation='horizontal' className='w-auto'>
													<Checkbox
														id={`serial-${item.id}-${serial}`}
														checked={draft(item.id).serials.includes(serial)}
														onCheckedChange={(checked) =>
															setLine(item.id, {
																serials:
																	checked === true
																		? [...draft(item.id).serials, serial]
																		: draft(item.id).serials.filter((value) => value !== serial),
															})
														}
													/>
													<FieldLabel htmlFor={`serial-${item.id}-${serial}`}>{serial}</FieldLabel>
												</Field>
											))}
										</div>
										{fieldError(`serial-${item.id}-${item.serialNumbers[0] ?? ''}`)}
										<FieldDescription>{t('procurement:returns.serialHint')}</FieldDescription>
									</Field>
								) : (
									<Field data-invalid={invalid(`rt-qty-${item.id}`)}>
										<FieldLabel htmlFor={`rt-qty-${item.id}`}>{t('procurement:return.quantity')}</FieldLabel>
										<Input
											id={`rt-qty-${item.id}`}
											type='number'
											min='0'
											max={item.returnableQuantity}
											step='0.001'
											inputMode='decimal'
											aria-invalid={invalid(`rt-qty-${item.id}`)}
											value={draft(item.id).quantity}
											onChange={(event) => setLine(item.id, { quantity: event.target.value })}
										/>
										{fieldError(`rt-qty-${item.id}`)}
									</Field>
								)}
							</div>
						))}
						<Field>
							<FieldLabel htmlFor='rt-notes' optional>{t('procurement:return.notes')}</FieldLabel>
							<Textarea id='rt-notes' rows={2} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />
						</Field>
					</CardContent>
				</Card>
			)}

			<div className='flex justify-end gap-2'>
				<Button
					type='button'
					variant='outline'
					onClick={() =>
						onCancel
							? onCancel()
							: void (initial
									? navigate({ to: '/procurement/purchase-returns/$purchaseReturnId', params: { purchaseReturnId: initial.id } })
									: navigate({ to: '/procurement/purchase-returns' }))
					}
				>
					{t('common:action.cancel')}
				</Button>
				<Button type='submit' disabled={submitting}>
					{t('procurement:returns.saveDraft')}
				</Button>
			</div>
		</form>
	);
}

/** Create-purchase-return dialog; `goodsReceiptId` prefills a receipt. */
export function PurchaseReturnCreateDialog({
	open,
	onOpenChange,
	goodsReceiptId,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	goodsReceiptId?: string;
}) {
	const { t } = useTranslation(['procurement', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const receipts = useQuery(returnableReceiptsQueryOptions());
	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('procurement:returns.new')}
			description={t('procurement:returns.newHint')}
			className='sm:max-w-3xl'
		>
			<PurchaseReturnForm
				receipts={receipts.data ?? []}
				loading={receipts.isPending}
				initialReceiptId={goodsReceiptId}
				onCancel={() => onOpenChange(false)}
				onSubmit={async (input) => {
					const created = await createPurchaseReturn(input);
					await queryClient.invalidateQueries({ queryKey: ['procurement'] });
					toast.success(t('procurement:returns.saved'));
					onOpenChange(false);
					void navigate({
						to: '/procurement/purchase-returns/$purchaseReturnId',
						params: { purchaseReturnId: created.id },
					});
				}}
			/>
		</FormDialog>
	);
}
