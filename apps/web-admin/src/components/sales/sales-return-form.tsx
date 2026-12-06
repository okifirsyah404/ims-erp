import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel as BaseFieldLabel } from '@ims-erp/ui/components/field';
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
	createSalesReturn,
	returnableDeliveriesQueryOptions,
	type TSalesReturnDetail,
	type TSalesReturnInput,
	type TReturnableDelivery,
} from '@/lib/sales-return-api';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { toast } from '@/components/toast';
import { focusControl } from '@/lib/form-validation';

type TLineDraft = { quantity: string; serials: string[] };

/**
 * The delivery notes a return can be made from. When editing, the return's own
 * lines are added back: the server counts them as taken while the draft
 * exists, so without this the draft could not keep its own quantities.
 */
function withOwnLines(receipts: TReturnableDelivery[], initial?: TSalesReturnDetail): TReturnableDelivery[] {
	if (!initial) return receipts;
	const base = receipts.find((receipt) => receipt.id === initial.deliveryNoteId);
	const merged: TReturnableDelivery = base
		? { ...base, items: base.items.map((item) => ({ ...item, serialNumbers: [...item.serialNumbers] })) }
		: {
				id: initial.deliveryNoteId,
				code: initial.deliveryNoteCode,
				deliveryDate: '',
				orderId: initial.orderId,
				orderCode: initial.orderCode,
				customerName: initial.customerName,
				warehouseId: initial.warehouseId,
				items: [],
			};
	for (const line of initial.items) {
		const found = merged.items.find((item) => item.id === line.deliveryNoteItemId);
		if (found) {
			found.returnableQuantity = (Number(found.returnableQuantity) + Number(line.quantity)).toFixed(3);
			found.serialNumbers = [...found.serialNumbers, ...(line.serialNumbers ?? [])].sort();
		} else {
			merged.items.push({
				id: line.deliveryNoteItemId,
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
	return [merged, ...receipts.filter((receipt) => receipt.id !== initial.deliveryNoteId)];
}

/**
 * Create or edit a draft sales return (ERP-0065).
 *
 * @remarks
 * P7-6 form pattern (U-7a F13/F14): the button is enabled whatever is filled
 * in; saving checks the delivery note, date, reason and the lines here, lists
 * the problems at the top, shows each under its field and focuses the first.
 * Before a delivery note is chosen a hint explains that its items appear
 * after it. `onSubmit` throws on a refused save; the message stays on the
 * form. The server repeats every check.
 */
export function SalesReturnForm({
	receipts,
	initial,
	initialDeliveryId,
	onSubmit,
	onCancel,
}: {
	receipts: TReturnableDelivery[];
	initial?: TSalesReturnDetail;
	initialDeliveryId?: string;
	onSubmit: (input: TSalesReturnInput) => Promise<void>;
	/** Close the dialog; falls back to the list page outside a dialog. */
	onCancel?: () => void;
}) {
	const { t, i18n } = useTranslation(['sales', 'common']);
	const navigate = useNavigate();
	const options = useMemo(() => withOwnLines(receipts, initial), [receipts, initial]);
	const [deliveryId, setDeliveryId] = useState(initial?.deliveryNoteId ?? initialDeliveryId ?? '');
	const [returnDate, setReturnDate] = useState(initial?.returnDate ?? todayBusinessDate());
	const [reason, setReason] = useState(initial?.reason ?? '');
	const [notes, setNotes] = useState(initial?.notes ?? '');
	const [lines, setLines] = useState<Record<string, TLineDraft>>(() =>
		Object.fromEntries(
			(initial?.items ?? []).map((item) => [item.deliveryNoteItemId, { quantity: String(Number(item.quantity)), serials: item.serialNumbers ?? [] }]),
		),
	);
	const [submitting, setSubmitting] = useState(false);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const language = i18n.language === 'en' ? 'en-GB' : 'id-ID';

	const receipt = options.find((row) => row.id === deliveryId);
	// U-4: a delivery note by its number, order and customer; undefined while the list loads.
	const deliveryLabel = (id: string) => {
		const row = options.find((option) => option.id === id);
		return row ? `${row.code} — ${row.orderCode ?? '—'} — ${row.customerName}` : undefined;
	};
	const draft = (id: string): TLineDraft => lines[id] ?? { quantity: '', serials: [] };
	const setLine = (id: string, patch: Partial<TLineDraft>) => setLines((current) => ({ ...current, [id]: { ...draft(id), ...patch } }));
	const quantityOf = (item: TReturnableDelivery['items'][number]) =>
		item.isSerialized ? draft(item.id).serials.length : Number(draft(item.id).quantity);
	const chosen = receipt ? receipt.items.filter((item) => quantityOf(item) > 0) : [];

	/** Field errors keyed by control id, top to bottom (the focus order). */
	function validate(): Record<string, string> {
		const next: Record<string, string> = {};
		if (!receipt) next['srt-receipt'] = t('common:formError.required', { label: t('sales:delivery.code') });
		if (!returnDate) next['srt-date'] = t('common:formError.required', { label: t('sales:return.date') });
		if (!reason.trim()) next['srt-reason'] = t('common:formError.required', { label: t('sales:return.reason') });
		if (!receipt) return next;
		for (const item of receipt.items) {
			if (item.isSerialized) continue;
			const raw = draft(item.id).quantity.trim();
			if (raw === '') continue;
			const quantity = Number(raw);
			const label = `${t('sales:return.quantity')} ${item.name}`;
			if (!Number.isFinite(quantity) || quantity < 0) next[`srt-qty-${item.id}`] = t('common:formError.notNegative', { label });
			else if (quantity > Number(item.returnableQuantity)) {
				next[`srt-qty-${item.id}`] = t('common:formError.exceedsRemaining', {
					label,
					remaining: `${formatNumber(item.returnableQuantity, language)} ${item.unit}`,
				});
			}
		}
		if (chosen.length === 0 && receipt.items[0]) {
			const first = receipt.items[0];
			const id = first.isSerialized ? `srt-serials-${first.id}` : `srt-qty-${first.id}`;
			if (!next[id]) next[id] = t('sales:returns.noLines');
		}
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).map(([id, text]) => ({ id, text }));
	const errorOf = (id: string) => errors[id];

	return (
		<form
			noValidate
			className='flex flex-col gap-6'
			onSubmit={async (event) => {
				event.preventDefault();
				setFormMessage(null);
				const found = validate();
				setErrors(found);
				const first = Object.keys(found)[0];
				if (first) return focusControl(first);
				if (!receipt) return;
				setSubmitting(true);
				try {
					await onSubmit({
						deliveryNoteId: receipt.id,
						returnDate,
						reason: reason.trim(),
						notes: notes.trim() || null,
						lines: chosen.map((item) => ({
							deliveryNoteItemId: item.id,
							quantity: String(quantityOf(item)),
							serialNumbers: item.isSerialized ? draft(item.id).serials : null,
						})),
					});
				} catch (cause) {
					setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
				} finally {
					setSubmitting(false);
				}
			}}
		>
			<div className='flex flex-col gap-3'>
				<RequiredLegend />
				<FormErrorSummary items={summary} formMessage={formMessage} />
			</div>
			<Card>
				<CardHeader>
					<CardTitle>{t('sales:returns.source')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup className='grid gap-4 sm:grid-cols-2'>
						<Field className='sm:col-span-2' data-invalid={errorOf('srt-receipt') ? true : undefined}>
							<FieldLabel htmlFor='srt-receipt' required>
								{t('sales:delivery.code')}
							</FieldLabel>
							<Select
								disabled={!!initial}
								value={deliveryId || 'none'}
								onValueChange={(value: string | null) => {
									setDeliveryId(value === 'none' || value == null ? '' : value);
									setLines({});
								}}
							>
								<SelectTrigger id='srt-receipt' className='w-full' aria-invalid={Boolean(errorOf('srt-receipt'))}>
									{/* U-4: the trigger shows the delivery note number, never its UUID. */}
									<SelectValue>
										{(value: string) =>
											value === 'none'
												? t('sales:returns.pickDelivery')
												: (deliveryLabel(value) ?? t('sales:returns.pickDelivery'))
										}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='none'>{t('sales:returns.pickDelivery')}</SelectItem>
									{options.map((row) => (
										<SelectItem key={row.id} value={row.id}>
											{row.code} — {row.orderCode ?? '—'} — {row.customerName}
											{row.deliveryDate ? ` — ${formatBusinessDate(row.deliveryDate, i18n.language)}` : ''}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							{errorOf('srt-receipt') && <FieldError>{errorOf('srt-receipt')}</FieldError>}
							{options.length === 0 && <FieldDescription>{t('sales:returns.noDeliveries')}</FieldDescription>}
						</Field>
						<Field data-invalid={errorOf('srt-date') ? true : undefined}>
							<FieldLabel htmlFor='srt-date' required>
								{t('sales:return.date')}
							</FieldLabel>
							<DatePicker id='srt-date' required value={returnDate} onChange={setReturnDate} />
							{errorOf('srt-date') && <FieldError>{errorOf('srt-date')}</FieldError>}
						</Field>
						<Field className='sm:col-span-2' data-invalid={errorOf('srt-reason') ? true : undefined}>
							<FieldLabel htmlFor='srt-reason' required>
								{t('sales:return.reason')}
							</FieldLabel>
							<Textarea
								id='srt-reason'
								rows={2}
								maxLength={2000}
								aria-invalid={Boolean(errorOf('srt-reason'))}
								value={reason}
								onChange={(event) => setReason(event.target.value)}
							/>
							{errorOf('srt-reason') ? (
								<FieldError>{errorOf('srt-reason')}</FieldError>
							) : (
								<FieldDescription>{t('sales:returns.reasonHint')}</FieldDescription>
							)}
						</Field>
					</FieldGroup>
				</CardContent>
			</Card>

			{!receipt && (
				<p role='status' className='rounded-md border border-dashed p-4 text-sm text-muted-foreground'>
					{t('sales:returns.pickDeliveryFirst')}
				</p>
			)}

			{receipt && (
				<Card>
					<CardHeader>
						<CardTitle>{t('sales:returns.lines')}</CardTitle>
					</CardHeader>
					<CardContent className='flex flex-col gap-4'>
						{receipt.items.map((item) => (
							<div key={item.id} className='grid gap-3 rounded-md border p-3 sm:grid-cols-3'>
								<div className='text-sm sm:col-span-3'>
									<span className='font-medium'>{item.name}</span>
									<span className='text-muted-foreground'>
										{' '}
										· {item.sku} ·{' '}
										{t('sales:returns.returnable', {
											quantity: formatNumber(item.returnableQuantity, language),
											unit: item.unit,
										})}
									</span>
								</div>
								{item.isSerialized ? (
									<Field className='sm:col-span-3' data-invalid={errorOf(`srt-serials-${item.id}`) ? true : undefined}>
										<FieldLabel id={`srt-serials-${item.id}`} tabIndex={-1}>
											{t('sales:return.serialNumbers')}
										</FieldLabel>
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
													<BaseFieldLabel htmlFor={`serial-${item.id}-${serial}`}>{serial}</BaseFieldLabel>
												</Field>
											))}
										</div>
										{errorOf(`srt-serials-${item.id}`) ? (
											<FieldError>{errorOf(`srt-serials-${item.id}`)}</FieldError>
										) : (
											<FieldDescription>{t('sales:returns.serialHint')}</FieldDescription>
										)}
									</Field>
								) : (
									<Field data-invalid={errorOf(`srt-qty-${item.id}`) ? true : undefined}>
										<FieldLabel htmlFor={`srt-qty-${item.id}`}>{t('sales:return.quantity')}</FieldLabel>
										<Input
											id={`srt-qty-${item.id}`}
											type='number'
											min='0'
											max={item.returnableQuantity}
											step='0.001'
											inputMode='decimal'
											aria-invalid={Boolean(errorOf(`srt-qty-${item.id}`))}
											value={draft(item.id).quantity}
											onChange={(event) => setLine(item.id, { quantity: event.target.value })}
										/>
										{errorOf(`srt-qty-${item.id}`) && <FieldError>{errorOf(`srt-qty-${item.id}`)}</FieldError>}
									</Field>
								)}
							</div>
						))}
						<Field>
							<FieldLabel htmlFor='srt-notes' optional>
								{t('sales:return.notes')}
							</FieldLabel>
							<Textarea id='srt-notes' rows={2} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />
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
									? navigate({ to: '/sales/returns/$salesReturnId', params: { salesReturnId: initial.id } })
									: navigate({ to: '/sales/returns' }))
					}
				>
					{t('common:action.cancel')}
				</Button>
				<Button type='submit' disabled={submitting}>
					{submitting ? t('common:action.saving') : t('sales:returns.saveDraft')}
				</Button>
			</div>
		</form>
	);
}

/** Create-sales-return dialog; `deliveryNoteId` prefills a delivery. */
export function SalesReturnCreateDialog({
	open,
	onOpenChange,
	deliveryNoteId,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	deliveryNoteId?: string;
}) {
	const { t } = useTranslation(['sales', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const receipts = useQuery(returnableDeliveriesQueryOptions());
	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('sales:returns.new')}
			description={t('sales:returns.newHint')}
			className='sm:max-w-3xl'
		>
			<SalesReturnForm
				receipts={receipts.data ?? []}
				initialDeliveryId={deliveryNoteId}
				onCancel={() => onOpenChange(false)}
				onSubmit={async (input) => {
					// A refused save throws; the form keeps the message (P7-6).
					const created = await createSalesReturn(input);
					await queryClient.invalidateQueries({ queryKey: ['sales'] });
					toast.success(t('sales:returns.saved'));
					onOpenChange(false);
					void navigate({
						to: '/sales/returns/$salesReturnId',
						params: { salesReturnId: created.id },
					});
				}}
			/>
		</FormDialog>
	);
}
