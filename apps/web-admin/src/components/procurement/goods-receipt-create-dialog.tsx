import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PackageCheck } from 'lucide-react';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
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
import { EmptyState } from '@/components/empty-state';
import { FormDialog } from '@/components/form/form-dialog';
import { toast } from '@/components/toast';
import { todayBusinessDate } from '@/lib/format';
import { createGoodsReceipt, receivableOrdersQueryOptions, receivingWarehousesQueryOptions } from '@/lib/goods-receipt-api';

type TLineDraft = { quantity: string; serials: string; warranty: string };

/**
 * Create-goods-receipt dialog; `purchaseOrderId` prefills an order.
 *
 * @remarks
 * Each line starts at its open quantity (B10, F81): the usual receipt is
 * "everything that was still open", so only a short delivery needs typing.
 * P7-6 form pattern; the server repeats every check.
 */
export function GoodsReceiptCreateDialog({
	open,
	onOpenChange,
	purchaseOrderId: initialOrderId,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	purchaseOrderId?: string;
}) {
	const { t } = useTranslation(['procurement', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const orders = useQuery(receivableOrdersQueryOptions());
	const warehouses = useQuery(receivingWarehousesQueryOptions());
	const [purchaseOrderId, setPurchaseOrderId] = useState(initialOrderId ?? '');
	const [warehouseId, setWarehouseId] = useState('');
	const [binId, setBinId] = useState('');
	const [receiptDate, setReceiptDate] = useState(todayBusinessDate());
	const [supplierDeliveryRef, setSupplierDeliveryRef] = useState('');
	const [notes, setNotes] = useState('');
	const [lines, setLines] = useState<Record<string, TLineDraft>>({});
	const [submitting, setSubmitting] = useState(false);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const warehouse = warehouses.data?.find((row) => row.id === warehouseId);

	const order = orders.data?.find((row) => row.id === purchaseOrderId);
	const openOf = (id: string) => Number(order?.items.find((item) => item.id === id)?.openQuantity ?? 0);
	const draft = (id: string): TLineDraft =>
		lines[id] ?? { quantity: openOf(id) > 0 ? String(openOf(id)) : '', serials: '', warranty: '' };
	const setLine = (id: string, patch: Partial<TLineDraft>) => setLines((current) => ({ ...current, [id]: { ...draft(id), ...patch } }));
	const serialsOf = (line: TLineDraft) => line.serials.split(/[\n,]/).map((value) => value.trim()).filter(Boolean);

	function validate(): TFormErrors {
		const required = (label: string) => t('common:formError.required', { label });
		const next: TFormErrors = {};
		if (!order) next['gr-po'] = required(t('procurement:po.code'));
		if (!warehouseId) next['gr-warehouse'] = required(t('procurement:receipt.warehouse'));
		if (!receiptDate) next['gr-date'] = required(t('procurement:receipt.date'));
		if (!order) return next;
		const open = order.items.filter((item) => Number(item.openQuantity) > 0);
		if (open.length > 0 && !open.some((item) => Number(draft(item.id).quantity) > 0))
			next[`gr-qty-${open[0]!.id}`] = t('procurement:receipts.nothingReceived');
		for (const item of open) {
			const line = draft(item.id);
			const quantity = Number(line.quantity || '0');
			const label = `${item.name}: ${t('procurement:receipt.quantity')}`;
			if (quantity < 0) next[`gr-qty-${item.id}`] = t('common:formError.notNegative', { label });
			else if (quantity > Number(item.openQuantity))
				next[`gr-qty-${item.id}`] = t('common:formError.exceedsRemaining', { label, remaining: `${Number(item.openQuantity)} ${item.unit}` });
			else if (item.isSerialized && quantity > 0 && serialsOf(line).length !== quantity)
				next[`gr-serials-${item.id}`] = t('procurement:receipts.serialCount', { name: item.name, quantity });
		}
		return next;
	}
	const fieldError = (id: string) => errors[id] && <FieldError>{errors[id]}</FieldError>;
	const invalid = (id: string) => (errors[id] ? true : undefined);

	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('procurement:receipts.new')}
			description={t('procurement:receipts.newHint')}
			className='sm:max-w-4xl'
		>
			<form
				noValidate
				className='flex flex-col gap-6'
				onSubmit={async (event) => {
					event.preventDefault();
					setFormMessage(null);
					if (!acceptOrFocus(validate(), setErrors) || !order) return;
					const chosen = order.items
						.map((item) => ({ item, line: draft(item.id) }))
						.filter(({ line }) => Number(line.quantity) > 0);
					setSubmitting(true);
					try {
						const created = await createGoodsReceipt({
							purchaseOrderId,
							warehouseId,
							binId: binId || null,
							receiptDate,
							supplierDeliveryRef: supplierDeliveryRef.trim() || null,
							notes: notes.trim() || null,
							lines: chosen.map(({ item, line }) => ({
								purchaseOrderItemId: item.id,
								quantity: line.quantity,
								serialNumbers: item.isSerialized ? serialsOf(line) : null,
								supplierWarrantyExpiresOn: item.isSerialized && line.warranty ? line.warranty : null,
							})),
						});
						await queryClient.invalidateQueries({ queryKey: ['procurement'] });
						toast.success(t('procurement:receipts.saved'));
						onOpenChange(false);
						void navigate({ to: '/procurement/receipts/$receiptId', params: { receiptId: created.id } });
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
						<CardTitle>{t('procurement:receipts.source')}</CardTitle>
					</CardHeader>
					<CardContent>
						<FieldGroup className='grid gap-4 sm:grid-cols-2'>
							<Field className='sm:col-span-2' data-invalid={invalid('gr-po')}>
								<FieldLabel htmlFor='gr-po' required>
									{t('procurement:po.code')}
								</FieldLabel>
								<Select
									value={purchaseOrderId || 'none'}
									onValueChange={(value: string | null) => {
										setPurchaseOrderId(value === 'none' || value == null ? '' : value);
										setLines({});
									}}
								>
									<SelectTrigger id='gr-po' className='w-full' aria-invalid={invalid('gr-po')}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value='none'>{t('procurement:receipts.pickOrder')}</SelectItem>
										{(orders.data ?? []).map((row) => (
											<SelectItem key={row.id} value={row.id}>
												{row.code} — {row.supplierName} — {row.subject}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								{fieldError('gr-po')}
								{orders.data?.length === 0 && (
									<EmptyState
										icon={PackageCheck}
										title={t('procurement:receipts.noOrders')}
										size='sm'
									/>
								)}
							</Field>
							<Field data-invalid={invalid('gr-warehouse')}>
								<FieldLabel htmlFor='gr-warehouse' required>
									{t('procurement:receipt.warehouse')}
								</FieldLabel>
								<Select
									value={warehouseId || 'none'}
									onValueChange={(value: string | null) => {
										setWarehouseId(value === 'none' || value == null ? '' : value);
										setBinId('');
									}}
								>
									<SelectTrigger id='gr-warehouse' className='w-full' aria-invalid={invalid('gr-warehouse')}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value='none'>{t('procurement:receipts.pickWarehouse')}</SelectItem>
										{(warehouses.data ?? []).map((row) => (
											<SelectItem key={row.id} value={row.id}>
												{row.code} — {row.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								{fieldError('gr-warehouse')}
							</Field>
							<Field>
								<FieldLabel htmlFor='gr-bin' optional>
									{t('procurement:receipt.bin')}
								</FieldLabel>
								<Select
									disabled={!warehouse}
									value={binId || 'none'}
									onValueChange={(value: string | null) => setBinId(value === 'none' || value == null ? '' : value)}
								>
									<SelectTrigger id='gr-bin' className='w-full'>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value='none'>{t('procurement:receipts.noBin')}</SelectItem>
										{(warehouse?.storages ?? []).map((storage) => (
											<SelectItem key={storage.id} value={storage.id}>
												{storage.code}
												{storage.name ? ` — ${storage.name}` : ''}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<Field data-invalid={invalid('gr-date')}>
								<FieldLabel htmlFor='gr-date' required>
									{t('procurement:receipt.date')}
								</FieldLabel>
								<DatePicker id='gr-date' required value={receiptDate} onChange={setReceiptDate} />
								{fieldError('gr-date')}
							</Field>
							<Field>
								<FieldLabel htmlFor='gr-ref' optional>{t('procurement:receipt.supplierDeliveryRef')}</FieldLabel>
								<Input id='gr-ref' maxLength={100} value={supplierDeliveryRef} onChange={(event) => setSupplierDeliveryRef(event.target.value)} />
							</Field>
						</FieldGroup>
					</CardContent>
				</Card>

				{order && (
					<Card>
						<CardHeader>
							<CardTitle>{t('procurement:receipts.lines')}</CardTitle>
						</CardHeader>
						<CardContent className='flex flex-col gap-4'>
							{order.items.map((item) => (
								<div key={item.id} className='grid gap-3 rounded-md border p-3 sm:grid-cols-3'>
									<div className='text-sm sm:col-span-3'>
										<span className='font-medium'>{item.name}</span>
										<span className='text-muted-foreground'>
											{' '}
											· {item.sku} · {t('procurement:receipts.open', { quantity: Number(item.openQuantity), unit: item.unit })}
										</span>
									</div>
									<Field data-invalid={invalid(`gr-qty-${item.id}`)}>
										<FieldLabel htmlFor={`gr-qty-${item.id}`}>{t('procurement:receipt.quantity')}</FieldLabel>
										<Input
											id={`gr-qty-${item.id}`}
											type='number'
											min='0'
											max={item.openQuantity}
											step={item.isSerialized ? '1' : '0.001'}
											inputMode='decimal'
											aria-invalid={invalid(`gr-qty-${item.id}`)}
											value={draft(item.id).quantity}
											disabled={Number(item.openQuantity) === 0}
											onChange={(event) => setLine(item.id, { quantity: event.target.value })}
										/>
										{fieldError(`gr-qty-${item.id}`)}
									</Field>
									{item.isSerialized && (
										<Field className='sm:col-span-2' data-invalid={invalid(`gr-serials-${item.id}`)}>
											{/* Required: the backend refuses a serialised line unless
											    there is exactly one distinct serial per unit received. */}
											<FieldLabel htmlFor={`gr-serials-${item.id}`} required={Number(draft(item.id).quantity) > 0}>
												{t('procurement:receipt.serialNumbers')}
											</FieldLabel>
											<Textarea
												id={`gr-serials-${item.id}`}
												rows={2}
												aria-invalid={invalid(`gr-serials-${item.id}`)}
												value={draft(item.id).serials}
												onChange={(event) => setLine(item.id, { serials: event.target.value })}
											/>
											{errors[`gr-serials-${item.id}`] ? (
												fieldError(`gr-serials-${item.id}`)
											) : (
												<FieldDescription>{t('procurement:receipt.serialHint')}</FieldDescription>
											)}
										</Field>
									)}
									{item.isSerialized && (
										<Field>
											<FieldLabel htmlFor={`gr-warranty-${item.id}`} optional>
												{t('procurement:receipt.supplierWarranty')}
											</FieldLabel>
											<Input
												id={`gr-warranty-${item.id}`}
												type='date'
												value={draft(item.id).warranty}
												onChange={(event) => setLine(item.id, { warranty: event.target.value })}
											/>
											<FieldDescription>{t('procurement:receipt.supplierWarrantyHint')}</FieldDescription>
										</Field>
									)}
								</div>
							))}
							<Field>
								<FieldLabel htmlFor='gr-notes' optional>{t('procurement:receipt.notes')}</FieldLabel>
								<Textarea id='gr-notes' rows={2} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />
							</Field>
						</CardContent>
					</Card>
				)}

				<div className='flex justify-end gap-2'>
					<Button type='button' variant='outline' onClick={() => onOpenChange(false)}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={submitting}>
						{t('procurement:receipts.post')}
					</Button>
				</div>
			</form>
		</FormDialog>
	);
}
