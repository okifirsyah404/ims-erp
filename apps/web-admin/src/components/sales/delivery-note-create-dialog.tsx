import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { toast } from '@/components/toast';
import { FormDialog } from '@/components/form/form-dialog';
import {
	createDeliveryNote,
	deliverableOrdersQueryOptions,
	inStockSerialsQueryOptions,
	shippingWarehousesQueryOptions,
	type TDeliverableOrder,
} from '@/lib/delivery-note-api';
import { focusControl } from '@/lib/form-validation';
import { formatNumber, todayBusinessDate } from '@/lib/format';

type TLineDraft = { quantity: string; serials: string[]; remarks: string };
type TRecipient = { projectName: string; projectLocation: string; recipientName: string; recipientAddress: string; recipientPic: string; recipientContact: string };

const recipientOf = (order: TDeliverableOrder | undefined): TRecipient => ({
	projectName: order?.title ?? '',
	projectLocation: '',
	recipientName: order?.customerName ?? '',
	recipientAddress: order?.customerAddress ?? '',
	recipientPic: order?.attention ?? '',
	recipientContact: order?.customerContact ?? '',
});

/** In-stock serials of one line's item in the chosen warehouse, as checkboxes. */
function SerialPicker({
	lineId,
	itemType,
	itemId,
	warehouseId,
	value,
	onChange,
}: {
	lineId: string;
	itemType: 'product' | 'component';
	itemId: string;
	warehouseId: string;
	value: string[];
	onChange: (serials: string[]) => void;
}) {
	const { t } = useTranslation('sales');
	const serials = useQuery(inStockSerialsQueryOptions(itemType, itemId, warehouseId));
	if (!warehouseId) return <FieldDescription>{t('deliveries.noSerials')}</FieldDescription>;
	return (
		<div className='flex flex-col gap-2'>
			<FieldDescription>{t('deliveries.pickSerials', { count: serials.data?.length ?? 0 })}</FieldDescription>
			<div className='flex flex-wrap gap-x-4 gap-y-1'>
				{(serials.data ?? []).map((serial) => (
					<Field key={serial} orientation='horizontal' className='w-auto'>
						<Checkbox
							id={`dn-serial-${lineId}-${serial}`}
							name={`dn-serial-${lineId}`}
							value={serial}
							checked={value.includes(serial)}
							onCheckedChange={(checked) =>
								onChange(checked === true ? [...value, serial] : value.filter((entry) => entry !== serial))
							}
						/>
						<FieldLabel htmlFor={`dn-serial-${lineId}-${serial}`}>{serial}</FieldLabel>
					</Field>
				))}
			</div>
		</div>
	);
}

/**
 * Create-delivery-note dialog; `salesOrderId` prefills an order.
 *
 * @remarks
 * P7-6 form pattern (U-7a F10/F11): the button is enabled whatever is filled
 * in; saving checks the order, warehouse, date, recipient and the lines here,
 * lists the problems at the top, shows each under its field and focuses the
 * first. Before an order is chosen a hint explains that the recipient and
 * the items appear after it. The server repeats every check.
 */
export function DeliveryNoteCreateDialog({
	open,
	onOpenChange,
	salesOrderId: initialOrderId,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	salesOrderId?: string;
}) {
	const { t, i18n } = useTranslation(['sales', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const orders = useQuery(deliverableOrdersQueryOptions());
	const warehouses = useQuery(shippingWarehousesQueryOptions());
	const [salesOrderId, setSalesOrderId] = useState(initialOrderId ?? '');
	const [warehouseId, setWarehouseId] = useState('');
	const [binId, setBinId] = useState('');
	const [deliveryDate, setDeliveryDate] = useState(todayBusinessDate());
	const [recipient, setRecipient] = useState<TRecipient>(recipientOf(undefined));
	const [driverName, setDriverName] = useState('');
	const [vehicleNumber, setVehicleNumber] = useState('');
	// The note is printed in Indonesian whatever the UI language.
	const [notes, setNotes] = useState<string>(() => i18n.getFixedT('id', 'sales')('delivery.defaultNotes'));
	const [lines, setLines] = useState<Record<string, TLineDraft>>({});
	const [submitting, setSubmitting] = useState(false);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const order = orders.data?.find((row) => row.id === salesOrderId);
	const warehouse = warehouses.data?.find((row) => row.id === warehouseId);
	const draft = (id: string): TLineDraft => lines[id] ?? { quantity: '', serials: [], remarks: '' };
	const setLine = (id: string, patch: Partial<TLineDraft>) => setLines((current) => ({ ...current, [id]: { ...draft(id), ...patch } }));
	const setField = (key: keyof TRecipient, value: string) => setRecipient((current) => ({ ...current, [key]: value }));

	// Prefill the recipient from the order (also when it comes from the URL
	// and the orders load later): adjust state while rendering, not in an effect.
	const [prefilledFor, setPrefilledFor] = useState<string | null>(null);
	if (order && prefilledFor !== order.id) {
		setPrefilledFor(order.id);
		setRecipient(recipientOf(order));
	}

	const text = (value: string) => value.trim() || null;
	const language = i18n.language === 'en' ? 'en-GB' : 'id-ID';

	/** Field errors keyed by control id, top to bottom (the focus order). */
	function validate(): Record<string, string> {
		const next: Record<string, string> = {};
		const required = (id: string, label: string) => {
			next[id] = t('common:formError.required', { label });
		};
		if (!order) required('dn-order', t('sales:delivery.order'));
		if (!warehouseId) required('dn-warehouse', t('sales:delivery.warehouse'));
		if (!deliveryDate) required('dn-date', t('sales:delivery.date'));
		if (!order) return next;
		if (!recipient.recipientName.trim()) required('dn-recipientName', t('sales:delivery.recipientName'));
		let anyLine = false;
		for (const item of order.items) {
			const line = draft(item.id);
			if (line.quantity.trim() === '') continue;
			const quantity = Number(line.quantity);
			const id = `dn-qty-${item.id}`;
			const label = `${t('sales:delivery.quantity')} ${item.name}`;
			if (!Number.isFinite(quantity) || quantity < 0) next[id] = t('common:formError.notNegative', { label });
			else if (quantity > Number(item.openQuantity)) {
				next[id] = t('common:formError.exceedsRemaining', {
					label,
					remaining: `${formatNumber(Number(item.openQuantity), language)} ${item.unit}`,
				});
			} else if (quantity > 0) {
				anyLine = true;
				if (item.isSerialized && item.itemId && (item.itemType === 'product' || item.itemType === 'component') && line.serials.length !== quantity) {
					next[`dn-serials-${item.id}`] = t('sales:deliveries.serialCount', { count: quantity, name: item.name });
				}
			}
		}
		const firstOpen = order.items.find((item) => Number(item.openQuantity) > 0);
		if (!anyLine && firstOpen && !next[`dn-qty-${firstOpen.id}`]) next[`dn-qty-${firstOpen.id}`] = t('sales:deliveries.noLines');
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).map(([id, text]) => ({ id, text }));
	const errorOf = (id: string) => errors[id];
	const recipientFields: [keyof TRecipient, string][] = [
		['projectName', t('sales:delivery.projectName')],
		['projectLocation', t('sales:delivery.projectLocation')],
		['recipientName', t('sales:delivery.recipientName')],
		['recipientPic', t('sales:delivery.recipientPic')],
		['recipientContact', t('sales:delivery.recipientContact')],
	];

	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('sales:deliveries.new')}
			description={t('sales:deliveries.newHint')}
			className='sm:max-w-4xl'
		>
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
					if (!order) return;
					const chosen = order.items
						.map((item) => ({ item, line: draft(item.id) }))
						.filter(({ line }) => Number(line.quantity) > 0);
					setSubmitting(true);
					try {
						const created = await createDeliveryNote({
							orderId: salesOrderId,
							warehouseId,
							binId: binId || null,
							deliveryDate,
							projectName: text(recipient.projectName),
							projectLocation: text(recipient.projectLocation),
							recipientName: text(recipient.recipientName),
							recipientAddress: text(recipient.recipientAddress),
							recipientPic: text(recipient.recipientPic),
							recipientContact: text(recipient.recipientContact),
							driverName: text(driverName),
							vehicleNumber: text(vehicleNumber),
							notes: text(notes),
							lines: chosen.map(({ item, line }) => ({
								orderItemId: item.id,
								quantity: line.quantity,
								serialNumbers: item.isSerialized ? line.serials : null,
								remarks: text(line.remarks),
							})),
						});
						await queryClient.invalidateQueries({ queryKey: ['sales'] });
						toast.success(t('sales:deliveries.saved'));
						onOpenChange(false);
						void navigate({ to: '/sales/deliveries/$deliveryNoteId', params: { deliveryNoteId: created.id } });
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
						<CardTitle>{t('sales:deliveries.source')}</CardTitle>
					</CardHeader>
					<CardContent>
						<FieldGroup className='grid gap-4 sm:grid-cols-2'>
							<Field className='sm:col-span-2' data-invalid={errorOf('dn-order') ? true : undefined}>
								<FieldLabel htmlFor='dn-order' required>
									{t('sales:delivery.order')}
								</FieldLabel>
								<Select
									value={salesOrderId || 'none'}
									onValueChange={(value: string | null) => {
										setSalesOrderId(value === 'none' || value == null ? '' : value);
										setLines({});
									}}
								>
									<SelectTrigger id='dn-order' className='w-full' aria-invalid={Boolean(errorOf('dn-order'))}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value='none'>{t('sales:deliveries.pickOrder')}</SelectItem>
										{(orders.data ?? []).map((row) => (
											<SelectItem key={row.id} value={row.id}>
												{row.code} — {row.customerName} — {row.title}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								{errorOf('dn-order') && <FieldError>{errorOf('dn-order')}</FieldError>}
								{orders.data?.length === 0 && <FieldDescription>{t('sales:deliveries.noOrders')}</FieldDescription>}
							</Field>
							<Field data-invalid={errorOf('dn-warehouse') ? true : undefined}>
								<FieldLabel htmlFor='dn-warehouse' required>
									{t('sales:delivery.warehouse')}
								</FieldLabel>
								<Select
									value={warehouseId || 'none'}
									onValueChange={(value: string | null) => {
										setWarehouseId(value === 'none' || value == null ? '' : value);
										setBinId('');
										setLines((current) =>
											Object.fromEntries(Object.entries(current).map(([id, line]) => [id, { ...line, serials: [] }])),
										);
									}}
								>
									<SelectTrigger id='dn-warehouse' className='w-full' aria-invalid={Boolean(errorOf('dn-warehouse'))}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value='none'>{t('sales:deliveries.pickWarehouse')}</SelectItem>
										{(warehouses.data ?? []).map((row) => (
											<SelectItem key={row.id} value={row.id}>
												{row.code} — {row.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								{errorOf('dn-warehouse') && <FieldError>{errorOf('dn-warehouse')}</FieldError>}
							</Field>
							<Field>
								<FieldLabel htmlFor='dn-bin' optional>
									{t('sales:delivery.bin')}
								</FieldLabel>
								<Select
									disabled={!warehouse}
									value={binId || 'none'}
									onValueChange={(value: string | null) => setBinId(value === 'none' || value == null ? '' : value)}
								>
									<SelectTrigger id='dn-bin' className='w-full'>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value='none'>{t('sales:deliveries.noBin')}</SelectItem>
										{(warehouse?.storages ?? []).map((storage) => (
											<SelectItem key={storage.id} value={storage.id}>
												{storage.code}
												{storage.name ? ` — ${storage.name}` : ''}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<Field data-invalid={errorOf('dn-date') ? true : undefined}>
								<FieldLabel htmlFor='dn-date' required>
									{t('sales:delivery.date')}
								</FieldLabel>
								<DatePicker id='dn-date' required value={deliveryDate} onChange={setDeliveryDate} />
								{errorOf('dn-date') && <FieldError>{errorOf('dn-date')}</FieldError>}
							</Field>
						</FieldGroup>
					</CardContent>
				</Card>

				{!order && (
					<p role='status' className='rounded-md border border-dashed p-4 text-sm text-muted-foreground'>
						{t('sales:deliveries.pickOrderFirst')}
					</p>
				)}

				{order && (
					<>
						<Card>
							<CardHeader>
								<CardTitle>{t('sales:deliveries.recipient')}</CardTitle>
							</CardHeader>
							<CardContent>
								<FieldGroup className='grid gap-4 sm:grid-cols-2'>
									{recipientFields.map(([key, label]) => (
										<Field key={key} data-invalid={errorOf(`dn-${key}`) ? true : undefined}>
											<FieldLabel htmlFor={`dn-${key}`} required={key === 'recipientName'} optional={key !== 'recipientName'}>
												{label}
											</FieldLabel>
											<Input
												id={`dn-${key}`}
												maxLength={key === 'recipientPic' || key === 'recipientContact' ? 200 : 300}
												aria-invalid={Boolean(errorOf(`dn-${key}`))}
												value={recipient[key]}
												onChange={(event) => setField(key, event.target.value)}
											/>
											{errorOf(`dn-${key}`) && <FieldError>{errorOf(`dn-${key}`)}</FieldError>}
											{key === 'recipientContact' && <FieldDescription>{t('sales:deliveries.contactHint')}</FieldDescription>}
										</Field>
									))}
									<Field className='sm:col-span-2'>
										<FieldLabel htmlFor='dn-recipientAddress' optional>
											{t('sales:delivery.recipientAddress')}
										</FieldLabel>
										<Textarea
											id='dn-recipientAddress'
											rows={2}
											maxLength={1000}
											value={recipient.recipientAddress}
											onChange={(event) => setField('recipientAddress', event.target.value)}
										/>
									</Field>
								</FieldGroup>
							</CardContent>
						</Card>

						<Card>
							<CardHeader>
								<CardTitle>{t('sales:deliveries.lines')}</CardTitle>
							</CardHeader>
							<p className='px-6 text-sm text-muted-foreground'>{t('sales:deliveries.linesHint')}</p>
							<CardContent className='flex flex-col gap-4'>
								{order.items.map((item) => (
									<div key={item.id} className='grid gap-3 rounded-md border p-3 sm:grid-cols-3'>
										<div className='text-sm sm:col-span-3'>
											<span className='font-medium'>{item.name}</span>
											<span className='text-muted-foreground'>
												{item.sku ? ` · ${item.sku}` : ''} ·{' '}
												{t('sales:deliveries.open', { quantity: Number(item.openQuantity), unit: item.unit })}
											</span>
											{!item.isStockTracked && <div className='text-xs text-muted-foreground'>{t('sales:deliveries.notStock')}</div>}
										</div>
										<Field data-invalid={errorOf(`dn-qty-${item.id}`) ? true : undefined}>
											<FieldLabel htmlFor={`dn-qty-${item.id}`}>{t('sales:delivery.quantity')}</FieldLabel>
											<Input
												id={`dn-qty-${item.id}`}
												type='number'
												min='0'
												max={item.openQuantity}
												step={item.isSerialized ? '1' : '0.001'}
												inputMode='decimal'
												value={draft(item.id).quantity}
												disabled={Number(item.openQuantity) === 0}
												aria-invalid={Boolean(errorOf(`dn-qty-${item.id}`))}
												onChange={(event) => setLine(item.id, { quantity: event.target.value })}
											/>
											{errorOf(`dn-qty-${item.id}`) && <FieldError>{errorOf(`dn-qty-${item.id}`)}</FieldError>}
										</Field>
										<Field className='sm:col-span-2'>
											<FieldLabel htmlFor={`dn-remarks-${item.id}`} optional>{t('sales:delivery.remarks')}</FieldLabel>
											<Input
												id={`dn-remarks-${item.id}`}
												maxLength={500}
												value={draft(item.id).remarks}
												onChange={(event) => setLine(item.id, { remarks: event.target.value })}
											/>
										</Field>
										{item.isSerialized && item.itemId && (item.itemType === 'product' || item.itemType === 'component') && Number(draft(item.id).quantity) > 0 && (
											<Field className='sm:col-span-3' data-invalid={errorOf(`dn-serials-${item.id}`) ? true : undefined}>
												<FieldLabel id={`dn-serials-${item.id}`} tabIndex={-1} required>
													{t('sales:delivery.serialNumbers')}
												</FieldLabel>
												<SerialPicker
													lineId={item.id}
													itemType={item.itemType}
													itemId={item.itemId}
													warehouseId={warehouseId}
													value={draft(item.id).serials}
													onChange={(serials) => setLine(item.id, { serials })}
												/>
												{errorOf(`dn-serials-${item.id}`) && <FieldError>{errorOf(`dn-serials-${item.id}`)}</FieldError>}
											</Field>
										)}
									</div>
								))}
							</CardContent>
						</Card>

						<Card>
							<CardHeader>
								<CardTitle>{t('sales:deliveries.transport')}</CardTitle>
							</CardHeader>
							<CardContent>
								<FieldGroup className='grid gap-4 sm:grid-cols-2'>
									<Field>
										<FieldLabel htmlFor='dn-driver' optional>{t('sales:delivery.driverName')}</FieldLabel>
										<Input id='dn-driver' maxLength={200} value={driverName} onChange={(event) => setDriverName(event.target.value)} />
									</Field>
									<Field>
										<FieldLabel htmlFor='dn-vehicle' optional>{t('sales:delivery.vehicleNumber')}</FieldLabel>
										<Input id='dn-vehicle' maxLength={32} value={vehicleNumber} onChange={(event) => setVehicleNumber(event.target.value)} />
									</Field>
									<Field className='sm:col-span-2'>
										<FieldLabel htmlFor='dn-notes' optional>{t('sales:delivery.notes')}</FieldLabel>
										<Textarea id='dn-notes' rows={3} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />
									</Field>
								</FieldGroup>
							</CardContent>
						</Card>
					</>
				)}

				<div className='flex justify-end gap-2'>
					<Button type='button' variant='outline' onClick={() => onOpenChange(false)}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={submitting}>
						{submitting ? t('common:action.saving') : t('sales:deliveries.save')}
					</Button>
				</div>
			</form>
		</FormDialog>
	);
}
