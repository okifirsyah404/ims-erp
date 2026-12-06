import { MoneyInput } from '@/components/money-input';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel } from '@/components/form/field-label';
import { Input } from '@ims-erp/ui/components/input';
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from '@ims-erp/ui/components/input-group';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { Search } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { customerQueryOptions, customersQueryOptions } from '@/lib/customer-api';
import { formatIdr, minorToRupiah, rupiahToMinor, todayBusinessDate } from '@/lib/format';
import { ITEM_UNIT_LABELS, listProducts, type TItemUnitLabel, type TProduct, type TProductKind } from '@/lib/inventory-api';
import {
	createQuotation,
	percentDiscount,
	previewLineTotal,
	previewTotals,
	type TQuotationDetail,
	type TQuotationInput,
	vatRateQueryOptions,
} from '@/lib/quotation-api';
import { companyProfileQueryOptions } from '@/lib/company-api';
import { ticketQueryOptions } from '@/lib/service-ticket-api';
import { FormDialog } from '@/components/form/form-dialog';
import { toast } from '@/components/toast';

/** A business date `days` later (`YYYY-MM-DD`). */
function addDays(date: string, days: number): string {
	const value = new Date(`${date}T00:00:00Z`);
	value.setUTCDate(value.getUTCDate() + days);
	return value.toISOString().slice(0, 10);
}

/** FU3: a new quotation is valid for 14 days by default. */
const DEFAULT_VALIDITY_DAYS = 14;

/** A line while it is being edited: money as typed rupiah strings. */
type TLineDraft = {
	key: string;
	itemType: TProductKind | null;
	itemId: string | null;
	sku: string | null;
	name: string;
	specification: string;
	unit: TItemUnitLabel;
	quantity: string;
	unitPrice: string;
	discount: string;
	/** FU3: the discount is typed in rupiah or as a percent of the line. */
	discountMode: 'amount' | 'percent';
	discountPercent: string;
};

type TScheduleDraft = { key: string; label: string; percent: string };

const newKey = () => crypto.randomUUID();

/**
 * Create/edit form for a quotation (SPH). Money is typed in rupiah and sent
 * in minor units; the totals shown are a preview — the server recomputes
 * them from the lines.
 */
export function QuotationForm({
	quotation,
	initialCustomerId,
	leadId,
	initialTicket,
	defaultTerms,
	submitting,
	onSubmit,
	onCancel,
}: {
	quotation: TQuotationDetail | null;
	initialCustomerId?: string;
	leadId?: string;
	/** B-31: a new SPH for a paid ticket: title and one service line prefilled, the ticket linked. */
	initialTicket?: { id: string; title: string; lineName: string; unitPriceMinor: number };
	defaultTerms: string | null;
	submitting: boolean;
	onSubmit: (input: TQuotationInput & { leadId?: string | null }) => void;
	onCancel: () => void;
}) {
	const { t } = useTranslation(['sales', 'common']);
	const [customerId, setCustomerId] = useState(quotation?.customerId ?? initialCustomerId ?? '');
	const [customerSearch, setCustomerSearch] = useState('');
	const [title, setTitle] = useState(quotation?.title ?? initialTicket?.title ?? '');
	const [heading, setHeading] = useState(quotation?.heading ?? '');
	const [attention, setAttention] = useState(quotation?.attention ?? '');
	const [quotationDate, setQuotationDate] = useState(quotation?.quotationDate ?? todayBusinessDate());
	const [validUntil, setValidUntil] = useState(
		quotation?.validUntil ?? addDays(quotation?.quotationDate ?? todayBusinessDate(), DEFAULT_VALIDITY_DAYS),
	);
	// Follows the quotation date until the user picks a date themselves.
	const [validUntilTouched, setValidUntilTouched] = useState(!!quotation?.validUntil);
	const [validUntilMissing, setValidUntilMissing] = useState(false);
	const [paymentTerms, setPaymentTerms] = useState(quotation?.paymentTerms ?? '');
	const [guarantee, setGuarantee] = useState(quotation?.guarantee ?? '');
	const [vatEnabled, setVatEnabled] = useState(quotation?.vatEnabled ?? true);
	// OC4: empty = the tax master's rate on the quotation date.
	const [vatPercent, setVatPercent] = useState(quotation?.vatEnabled ? String(quotation.vatRateBps / 100) : '');
	const [vatReason, setVatReason] = useState(quotation?.vatRateReason ?? '');
	const [notes, setNotes] = useState(quotation?.notes ?? '');
	const [terms, setTerms] = useState(quotation?.terms ?? defaultTerms ?? '');
	const [schedule, setSchedule] = useState<TScheduleDraft[]>(
		(quotation?.paymentSchedule ?? []).map((term) => ({
			key: newKey(),
			label: term.label,
			percent: String(term.percentBps / 100),
		})),
	);
	const [lines, setLines] = useState<TLineDraft[]>(
		!quotation && initialTicket
			? [
					{
						key: newKey(),
						itemType: null,
						itemId: null,
						sku: null,
						name: initialTicket.lineName,
						specification: '',
						unit: 'paket',
						quantity: '1',
						unitPrice: minorToRupiah(initialTicket.unitPriceMinor),
						discount: '',
						discountMode: 'amount',
						discountPercent: '',
					},
				]
			: (quotation?.items ?? []).map((item) => ({
			key: newKey(),
			itemType: item.itemType,
			itemId: item.itemId,
			sku: item.sku,
			name: item.name,
			specification: item.specification ?? '',
			unit: item.unit,
			quantity: String(Number(item.quantity)),
			unitPrice: minorToRupiah(item.unitPrice),
			discount: item.discountAmount ? minorToRupiah(item.discountAmount) : '',
			discountMode: 'amount' as const,
			discountPercent: '',
		})),
	);
	const [itemSearch, setItemSearch] = useState('');
	const deferredCustomerSearch = useDeferredValue(customerSearch.trim());
	const deferredItemSearch = useDeferredValue(itemSearch.trim());

	const customers = useQuery(
		customersQueryOptions({ status: 'active', search: deferredCustomerSearch || undefined, limit: 20 }),
	);
	const customer = useQuery({ ...customerQueryOptions(customerId), enabled: customerId !== '' });
	const items = useQuery({
		queryKey: ['inventory', 'items', 'quotation-picker', deferredItemSearch] as const,
		queryFn: () => listProducts({ search: deferredItemSearch || undefined, activeOnly: true, limit: 20 }),
		enabled: deferredItemSearch !== '',
	});

	const customerOptions = customers.data?.data ?? [];
	const chosen = customer.data;
	const pickedInList = customerOptions.some((row) => row.id === customerId);

	const masterVat = useQuery(vatRateQueryOptions(quotationDate));
	const masterPercent = masterVat.data ? String(masterVat.data.rateBps / 100) : '';
	const shownVatPercent = vatPercent === '' ? masterPercent : vatPercent;
	const vatRateBps = Math.round(Number(shownVatPercent || '0') * 100);
	const vatDiffers = vatEnabled && !!masterVat.data && vatRateBps !== masterVat.data.rateBps;
	const grossOf = (line: TLineDraft) =>
		previewLineTotal({ quantity: line.quantity, unitPrice: line.unitPrice === '' ? null : rupiahToMinor(line.unitPrice), discountAmount: 0 });
	const discountOf = (line: TLineDraft) =>
		line.discountMode === 'percent' ? percentDiscount(grossOf(line), line.discountPercent) : rupiahToMinor(line.discount);
	const inputLines = lines.map((line) => ({
		itemType: line.itemType,
		itemId: line.itemId,
		name: line.name.trim() || null,
		specification: line.specification.trim() || null,
		unit: line.unit,
		quantity: line.quantity,
		unitPrice: line.unitPrice === '' ? null : rupiahToMinor(line.unitPrice),
		discountAmount: discountOf(line),
	}));
	const totals = previewTotals(inputLines, vatEnabled, vatRateBps);
	const scheduleTotal = schedule.reduce((sum, term) => sum + Math.round(Number(term.percent || '0') * 100), 0);
	const scheduleValid = schedule.length === 0 || scheduleTotal === 10_000;

	const patchLine = (key: string, patch: Partial<TLineDraft>) =>
		setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

	function addItem(item: TProduct) {
		setLines((current) => [
			...current,
			{
				key: newKey(),
				itemType: item.productKind,
				itemId: item.id,
				sku: item.sku,
				name: item.name,
				specification: item.specification ?? '',
				unit: item.unitLabel,
				quantity: '1',
				unitPrice: minorToRupiah(item.sellingPrice),
				discount: '',
				discountMode: 'amount',
				discountPercent: '',
			},
		]);
		setItemSearch('');
	}

	function addCustomLine() {
		setLines((current) => [
			...current,
			{ key: newKey(), itemType: null, itemId: null, sku: null, name: '', specification: '', unit: 'paket', quantity: '1', unitPrice: '', discount: '', discountMode: 'amount', discountPercent: '' },
		]);
	}

	return (
		<form
			className='flex flex-col gap-6'
			onSubmit={(event) => {
				event.preventDefault();
				// FU3: the valid-until date is required.
				if (!validUntil) {
					setValidUntilMissing(true);
					return;
				}
				onSubmit({
					customerId,
					// The billed company is the chosen person's (a contact of it), if any.
					companyId: chosen ? chosen.companyId : (quotation?.companyId ?? null),
					leadId: quotation ? quotation.leadId : (leadId ?? null),
					...(!quotation && initialTicket ? { ticketId: initialTicket.id } : {}),
					title: title.trim(),
					heading: heading.trim() || null,
					attention: attention.trim() || null,
					paymentTerms: paymentTerms.trim() || null,
					paymentSchedule: schedule.length
						? schedule.map((term) => ({ label: term.label.trim(), percentBps: Math.round(Number(term.percent) * 100) }))
						: null,
					guarantee: guarantee.trim() || null,
					quotationDate,
					validUntil,
					vatEnabled,
					vatRateBps: vatEnabled ? vatRateBps : null,
					vatRateReason: vatDiffers ? vatReason.trim() || null : null,
					notes: notes.trim() || null,
					terms: terms.trim() || null,
					lines: inputLines,
				});
			}}
		>
			<Card>
				<CardHeader>
					<CardTitle>{t('sales:form.customer')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup className='grid gap-4 sm:grid-cols-2'>
						<Field>
							<FieldLabel htmlFor='quotation-customer-search'>{t('sales:form.customerSearch')}</FieldLabel>
							<InputGroup>
								<InputGroupAddon align='inline-start'>
									<Search aria-hidden='true' />
								</InputGroupAddon>
								<InputGroupInput
									id='quotation-customer-search'
									type='search'
									value={customerSearch}
									onChange={(e) => setCustomerSearch(e.target.value)}
									placeholder={t('sales:form.customerSearchHint')}
								/>
							</InputGroup>
						</Field>
						<Field>
							<FieldLabel htmlFor='quotation-customer'>{t('sales:quotation.customer')}</FieldLabel>
							<Select
								required
								value={customerId === '' ? 'none' : customerId}
								onValueChange={(value: string | null) => {
									setCustomerId(value == null || value === 'none' ? '' : value);
								}}
							>
								<SelectTrigger id='quotation-customer' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='none'>{t('sales:form.pickCustomer')}</SelectItem>
									{!pickedInList && chosen && (
										<SelectItem value={chosen.id}>
											{chosen.code} — {chosen.name}
										</SelectItem>
									)}
									{customerOptions.map((row) => (
										<SelectItem key={row.id} value={row.id}>
											{row.code} — {row.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel htmlFor='quotation-attention' optional>{t('sales:quotation.attention')}</FieldLabel>
							<Input
								id='quotation-attention'
								maxLength={200}
								value={attention}
								onChange={(e) => setAttention(e.target.value)}
							/>
						</Field>
					</FieldGroup>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('sales:form.document')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup className='grid gap-4 sm:grid-cols-2'>
						<Field className='sm:col-span-2'>
							<FieldLabel htmlFor='quotation-title'>{t('sales:quotation.title')}</FieldLabel>
							<Input
								id='quotation-title'
								required
								maxLength={200}
								value={title}
								onChange={(e) => setTitle(e.target.value)}
							/>
						</Field>
						<Field className='sm:col-span-2'>
							<FieldLabel htmlFor='quotation-heading' optional>{t('sales:quotation.heading')}</FieldLabel>
							<Input
								id='quotation-heading'
								maxLength={120}
								value={heading}
								placeholder='QUOTATION'
								onChange={(e) => setHeading(e.target.value)}
							/>
							<FieldDescription>{t('sales:form.headingHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor='quotation-date'>{t('sales:quotation.date')}</FieldLabel>
							<DatePicker
								id='quotation-date'
								required
								value={quotationDate}
								onChange={(value) => {
									setQuotationDate(value);
									if (value && (!validUntilTouched || validUntil < value)) setValidUntil(addDays(value, DEFAULT_VALIDITY_DAYS));
								}}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor='quotation-valid-until' required>{t('sales:quotation.validUntil')}</FieldLabel>
							<DatePicker
								id='quotation-valid-until'
								min={quotationDate}
								required
								value={validUntil}
								onChange={(value) => {
									setValidUntil(value);
									setValidUntilTouched(true);
									if (value) setValidUntilMissing(false);
								}}
							/>
							{validUntilMissing && !validUntil ? (
								<p role='alert' className='text-destructive text-sm'>
									{t('sales:form.validUntilRequired')}
								</p>
							) : null}
							<FieldDescription>{t('sales:form.validUntilHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor='quotation-guarantee' optional>{t('sales:quotation.guarantee')}</FieldLabel>
							<Input
								id='quotation-guarantee'
								maxLength={300}
								value={guarantee}
								onChange={(e) => setGuarantee(e.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor='quotation-payment-terms' optional>{t('sales:quotation.paymentTerms')}</FieldLabel>
							<Input
								id='quotation-payment-terms'
								maxLength={300}
								value={paymentTerms}
								onChange={(e) => setPaymentTerms(e.target.value)}
							/>
							<FieldDescription>{t('sales:form.paymentTermsHint')}</FieldDescription>
						</Field>
					</FieldGroup>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('sales:form.lines')}</CardTitle>
				</CardHeader>
				<CardContent className='flex flex-col gap-4'>
					{lines.length === 0 && <p className='text-sm text-muted-foreground'>{t('sales:form.noLines')}</p>}
					{lines.map((line, index) => (
						<div key={line.key} className='grid gap-3 rounded-md border p-3 sm:grid-cols-6'>
							<div className='flex items-center justify-between sm:col-span-6'>
								<span className='text-sm font-medium'>
									{t('sales:form.lineNumber', { number: index + 1 })}
									{line.sku ? ` · ${line.sku}` : ` · ${t('sales:form.customLine')}`}
								</span>
								<Button
									type='button'
									variant='ghost'
									size='sm'
									onClick={() => setLines((current) => current.filter((row) => row.key !== line.key))}
								>
									{t('sales:form.removeLine')}
								</Button>
							</div>
							<Field className='sm:col-span-6'>
								<FieldLabel htmlFor={`line-name-${line.key}`}>{t('sales:line.name')}</FieldLabel>
								<Input
									id={`line-name-${line.key}`}
									required
									maxLength={300}
									value={line.name}
									onChange={(e) => patchLine(line.key, { name: e.target.value })}
								/>
							</Field>
							<Field className='sm:col-span-6'>
								<FieldLabel htmlFor={`line-spec-${line.key}`} optional>{t('sales:line.specification')}</FieldLabel>
								<Textarea
									id={`line-spec-${line.key}`}
									rows={2}
									maxLength={4000}
									value={line.specification}
									onChange={(e) => patchLine(line.key, { specification: e.target.value })}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`line-qty-${line.key}`}>{t('sales:line.quantity')}</FieldLabel>
								<Input
									id={`line-qty-${line.key}`}
									type='number'
									required
									min='0.001'
									step='0.001'
									inputMode='decimal'
									value={line.quantity}
									onChange={(e) => patchLine(line.key, { quantity: e.target.value })}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`line-unit-${line.key}`}>{t('sales:line.unit')}</FieldLabel>
								<Select
									value={line.unit}
									onValueChange={(value: string | null) => patchLine(line.key, { unit: value as TItemUnitLabel })}
								>
									<SelectTrigger id={`line-unit-${line.key}`} className='w-full'>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{ITEM_UNIT_LABELS.map((unit) => (
											<SelectItem key={unit} value={unit}>
												{unit}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<Field className='sm:col-span-2'>
								<FieldLabel htmlFor={`line-price-${line.key}`}>{t('sales:line.unitPrice')}</FieldLabel>
								<MoneyInput
									id={`line-price-${line.key}`}
									required
									value={line.unitPrice}
									onValueChange={(value) => patchLine(line.key, { unitPrice: value })}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`line-discount-${line.key}`} optional>
									{line.discountMode === 'percent' ? t('sales:line.discountPercent') : t('sales:line.discount')}
								</FieldLabel>
								<div className='flex gap-2'>
									<Select
										value={line.discountMode}
										onValueChange={(value) => {
											// Switching keeps the same discount: the percent fills the rupiah and back.
											if (value === 'amount') patchLine(line.key, { discountMode: 'amount', discount: minorToRupiah(discountOf(line)) });
											else if (value === 'percent') patchLine(line.key, { discountMode: 'percent' });
										}}
									>
										<SelectTrigger className='w-20' aria-label={t('sales:line.discountMode')}>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value='amount'>Rp</SelectItem>
											<SelectItem value='percent'>%</SelectItem>
										</SelectContent>
									</Select>
									{line.discountMode === 'percent' ? (
										<Input
											id={`line-discount-${line.key}`}
											type='number'
											min='0'
											max='100'
											step='0.01'
											inputMode='decimal'
											value={line.discountPercent}
											onChange={(e) => patchLine(line.key, { discountPercent: e.target.value })}
										/>
									) : (
										<MoneyInput
											id={`line-discount-${line.key}`}
											value={line.discount}
											onValueChange={(value) => patchLine(line.key, { discount: value })}
										/>
									)}
								</div>
								{line.discountMode === 'percent' ? (
									<FieldDescription>{t('sales:line.discountComputedHint', { amount: formatIdr(discountOf(line)) })}</FieldDescription>
								) : null}
							</Field>
							<div className='flex flex-col justify-end text-right text-sm'>
								<span className='text-muted-foreground'>{t('sales:line.total')}</span>
								<span className='font-medium'>{formatIdr(previewLineTotal(inputLines[index]!))}</span>
							</div>
						</div>
					))}

					<div className='flex flex-col gap-2 rounded-md border border-dashed p-3'>
						<FieldLabel htmlFor='quotation-item-search'>{t('sales:form.addItem')}</FieldLabel>
						<InputGroup>
							<InputGroupAddon align='inline-start'>
								<Search aria-hidden='true' />
							</InputGroupAddon>
							<InputGroupInput
								id='quotation-item-search'
								type='search'
								value={itemSearch}
								placeholder={t('sales:form.itemSearchHint')}
								onChange={(e) => setItemSearch(e.target.value)}
							/>
						</InputGroup>
						{deferredItemSearch !== '' && (
							<ul className='flex max-h-56 flex-col overflow-y-auto rounded-md border'>
								{(items.data?.data ?? []).map((item) => (
									<li key={item.id}>
										<button
											type='button'
											className='flex w-full justify-between gap-4 px-3 py-2 text-left text-sm hover:bg-muted'
											onClick={() => addItem(item)}
										>
											<span>
												<span className='font-medium'>{item.name}</span>
												<span className='text-muted-foreground'> · {item.sku}</span>
											</span>
											<span className='text-muted-foreground'>{formatIdr(item.sellingPrice)}</span>
										</button>
									</li>
								))}
								{items.data?.data.length === 0 && (
									<li>
										<EmptyState title={t('sales:form.noItems')} size='sm' />
									</li>
								)}
							</ul>
						)}
						<div>
							<Button type='button' variant='outline' size='sm' onClick={addCustomLine}>
								{t('sales:form.addCustomLine')}
							</Button>
						</div>
					</div>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('sales:form.totals')}</CardTitle>
				</CardHeader>
				<CardContent className='grid gap-6 sm:grid-cols-2'>
					<FieldGroup>
						<Field orientation='horizontal'>
							<Checkbox
								id='quotation-vat-enabled'
								checked={vatEnabled}
								onCheckedChange={(checked) => setVatEnabled(checked === true)}
							/>
							<FieldLabel htmlFor='quotation-vat-enabled'>{t('sales:quotation.vatEnabled')}</FieldLabel>
						</Field>
						{vatEnabled && (
							<Field>
								<FieldLabel htmlFor='quotation-vat'>{t('sales:quotation.vatRate')}</FieldLabel>
								<Input
									id='quotation-vat'
									type='number'
									min='0'
									max='100'
									step='0.01'
									inputMode='decimal'
									value={shownVatPercent}
									onChange={(e) => setVatPercent(e.target.value)}
								/>
								{masterVat.data ? (
									<FieldDescription>
										{masterVat.data.fromMaster
											? t('sales:quotation.vatFromMaster', { percent: masterPercent })
											: t('sales:quotation.vatFromDefault', { percent: masterPercent })}
									</FieldDescription>
								) : null}
							</Field>
						)}
						{vatDiffers && (
							<Field>
								<FieldLabel htmlFor='quotation-vat-reason' required>{t('sales:quotation.vatReason')}</FieldLabel>
								<Textarea
									id='quotation-vat-reason'
									required
									maxLength={500}
									value={vatReason}
									onChange={(e) => setVatReason(e.target.value)}
								/>
								<FieldDescription>{t('sales:quotation.vatReasonHint')}</FieldDescription>
							</Field>
						)}
						<div className='flex flex-col gap-2'>
							<span className='text-sm font-medium'>{t('sales:quotation.schedule')}</span>
							{schedule.map((term) => (
								<div key={term.key} className='flex gap-2'>
									<Input
										aria-label={t('sales:form.scheduleLabel')}
										placeholder={t('sales:form.scheduleLabel')}
										required
										maxLength={60}
										value={term.label}
										onChange={(e) =>
											setSchedule((rows) =>
												rows.map((row) => (row.key === term.key ? { ...row, label: e.target.value } : row)),
											)
										}
									/>
									<Input
										aria-label={t('sales:form.schedulePercent')}
										type='number'
										className='w-28'
										required
										min='0.01'
										max='100'
										step='0.01'
										inputMode='decimal'
										value={term.percent}
										onChange={(e) =>
											setSchedule((rows) =>
												rows.map((row) => (row.key === term.key ? { ...row, percent: e.target.value } : row)),
											)
										}
									/>
									<Button
										type='button'
										variant='ghost'
										size='sm'
										onClick={() => setSchedule((rows) => rows.filter((row) => row.key !== term.key))}
									>
										{t('sales:form.removeLine')}
									</Button>
								</div>
							))}
							{schedule.length < 6 && (
								<div>
									<Button
										type='button'
										variant='outline'
										size='sm'
										onClick={() => setSchedule((rows) => [...rows, { key: newKey(), label: '', percent: '' }])}
									>
										{t('sales:form.addTerm')}
									</Button>
								</div>
							)}
							{!scheduleValid && (
								<p className='text-sm text-destructive'>
									{t('sales:form.scheduleSum', { percent: scheduleTotal / 100 })}
								</p>
							)}
						</div>
					</FieldGroup>
					<dl className='flex flex-col gap-1 text-sm'>
						<div className='flex justify-between'>
							<dt>{t('sales:quotation.subtotal')}</dt>
							<dd>{formatIdr(totals.subtotal)}</dd>
						</div>
						<div className='flex justify-between'>
							<dt>{t('sales:quotation.discount')}</dt>
							<dd>− {formatIdr(totals.discountTotal)}</dd>
						</div>
						<div className='flex justify-between'>
							<dt>{t('sales:quotation.vat')}</dt>
							<dd>{formatIdr(totals.taxTotal)}</dd>
						</div>
						<div className='flex justify-between border-t pt-1 text-base font-bold'>
							<dt>{t('sales:quotation.grandTotal')}</dt>
							<dd>{formatIdr(totals.grandTotal)}</dd>
						</div>
					</dl>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('sales:quotation.termsAndNotes')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor='quotation-terms' optional>{t('sales:quotation.terms')}</FieldLabel>
							<Textarea
								id='quotation-terms'
								rows={5}
								maxLength={8000}
								value={terms}
								onChange={(e) => setTerms(e.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor='quotation-notes' optional>{t('sales:quotation.notes')}</FieldLabel>
							<Textarea
								id='quotation-notes'
								rows={3}
								maxLength={4000}
								value={notes}
								onChange={(e) => setNotes(e.target.value)}
							/>
						</Field>
					</FieldGroup>
				</CardContent>
				<CardFooter className='justify-end gap-2'>
					<Button type='button' variant='outline' onClick={onCancel}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={submitting || lines.length === 0 || !customerId || !scheduleValid}>
						{t('common:action.save')}
					</Button>
				</CardFooter>
			</Card>
		</form>
	);
}

/**
 * Create-quotation dialog (no `/new` route).
 *
 * @remarks
 * Carries the old route's preselection inputs as props: a customer, a
 * converted lead, or a paid service ticket.
 */
export function QuotationCreateDialog({
	open,
	onOpenChange,
	customerId,
	leadId,
	ticketId,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	customerId?: string;
	leadId?: string;
	ticketId?: string;
}) {
	const { t } = useTranslation(['sales', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [submitting, setSubmitting] = useState(false);
	const profile = useQuery(companyProfileQueryOptions());
	const ticket = useQuery({ ...ticketQueryOptions(ticketId ?? ''), enabled: Boolean(ticketId) });
	const source = ticketId ? ticket.data : undefined;

	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('sales:quotations.new')}
			className='sm:max-w-5xl'
		>
			<QuotationForm
				quotation={null}
				initialCustomerId={customerId ?? source?.customerId ?? undefined}
				leadId={leadId}
				initialTicket={
					source
						? {
								id: source.id,
								title: t('sales:freeInvoice.ticketTitle', { code: source.code }),
								lineName: t('sales:freeInvoice.ticketLine', {
									code: source.code,
									device: source.deviceDescription ?? '',
								}).trim(),
								unitPriceMinor: source.serviceCost,
							}
						: undefined
				}
				defaultTerms={profile.data?.defaultQuotationTerms ?? null}
				submitting={submitting}
				onCancel={() => onOpenChange(false)}
				onSubmit={async (input) => {
					setSubmitting(true);
					try {
						const created = await createQuotation(input);
						await queryClient.invalidateQueries({ queryKey: ['sales', 'quotations'] });
						toast.success(t('sales:quotations.saved'));
						onOpenChange(false);
						void navigate({
							to: '/sales/quotes/$quotationId',
							params: { quotationId: created.id },
						});
					} catch (cause) {
						toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
					} finally {
						setSubmitting(false);
					}
				}}
			/>
		</FormDialog>
	);
}
