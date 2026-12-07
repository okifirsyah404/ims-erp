import { MoneyInput } from '@/components/money-input';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProjectSelect } from '@/components/finance/project-select';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { SupplierCombobox } from '@/components/procurement/supplier-combobox';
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
import { formatBusinessDate, formatIdr, minorToRupiah, rupiahToMinor, todayBusinessDate } from '@/lib/format';
import { listProducts, type TProduct, type TProductKind } from '@/lib/inventory-api';
import { letterheadsQueryOptions } from '@/lib/letterhead-api';
import { toast } from '@/components/toast';
import { FormDialog } from '@/components/form/form-dialog';
import { createPurchaseOrder } from '@/lib/procurement-api';
import { PoPlaceholderHelp } from './po-placeholder-help';
import {
	openRequestLinesQueryOptions,
	PO_VAT_MODES,
	previewPoTotals,
	PURCHASE_CATEGORIES,
	purchaseTermTemplatesQueryOptions,
	type TOpenRequestLine,
	type TPoVatMode,
	type TPurchaseCategory,
	type TPurchaseOrderDetail,
	type TPurchaseOrderInput,
	getLastPurchasePrices,
	lastPurchasePricesQueryOptions,
	PRICE_WARNING_RATIO,
	type TLastPurchasePrice,
} from '@/lib/procurement-api';
import { supplierPeopleQueryOptions } from '@/lib/supplier-api';

/** FU6: the last purchase price under the price field; yellow when more than 20% away. */
function PriceHint({ line, last }: { line: { unitPrice: string }; last: TLastPurchasePrice | undefined }) {
	const { t, i18n } = useTranslation('procurement');
	if (!last) return null;
	const price = rupiahToMinor(line.unitPrice);
	const values = { price: formatIdr(last.unitPrice), code: last.purchaseOrderCode ?? '—', date: formatBusinessDate(last.orderDate, i18n.language) };
	const far = last.unitPrice > 0 && price > 0 && Math.abs(price - last.unitPrice) / last.unitPrice > PRICE_WARNING_RATIO;
	return far ? (
		<p role='status' className='rounded-md bg-amber-100 px-2 py-1 text-amber-900 text-xs dark:bg-amber-900/40 dark:text-amber-100'>
			{t('po.lastPriceWarning', values)}
		</p>
	) : (
		<p className='text-muted-foreground text-xs'>{t('po.lastPrice', values)}</p>
	);
}

type TLineDraft = {
	key: string;
	/** Catalog item (BE-9-1); empty while a free-text purchase request line is not mapped yet. */
	itemType: TProductKind | null;
	itemId: string;
	sku: string;
	name: string;
	unit: string;
	quantity: string;
	unitPrice: string;
	specification: string;
	/** The purchase request line this line orders (PR → PO), and what it asked for. */
	purchaseRequestItemId: string | null;
	requestLabel: string | null;
};

/** Item search used to map a free-text request line to an item of the master. */
function ItemMapper({ id, error, onPick }: { id: string; error?: string; onPick: (item: TProduct) => void }) {
	const { t } = useTranslation(['procurement']);
	const [search, setSearch] = useState('');
	const deferred = useDeferredValue(search.trim());
	const items = useQuery({
		queryKey: ['inventory', 'items', 'po-mapper', deferred] as const,
		queryFn: () => listProducts({ search: deferred || undefined, activeOnly: true, limit: 10 }),
		enabled: deferred !== '',
	});
	return (
		<Field className='flex flex-col gap-2 rounded-md border border-dashed border-amber-500 p-2' data-invalid={error ? true : undefined}>
			<FieldLabel htmlFor={id} required>
				{t('procurement:po.mapItem')}
			</FieldLabel>
			<Input
				id={id}
				type='search'
				placeholder={t('procurement:po.itemSearchHint')}
				aria-invalid={error ? true : undefined}
				value={search}
				onChange={(event) => setSearch(event.target.value)}
			/>
			{error && <FieldError>{error}</FieldError>}
			{deferred !== '' && (
				<ul className='flex max-h-40 flex-col overflow-y-auto rounded-md border'>
					{(items.data?.data ?? []).map((item) => (
						<li key={item.id}>
							<button
								type='button'
								className='flex w-full justify-between gap-4 px-3 py-2 text-left text-sm hover:bg-muted'
								onClick={() => onPick(item)}
							>
								<span>
									<span className='font-medium'>{item.name}</span>
									<span className='text-muted-foreground'> · {item.sku}</span>
								</span>
								<span className='text-muted-foreground'>{formatIdr(item.purchasePrice)}</span>
							</button>
						</li>
					))}
				</ul>
			)}
		</Field>
	);
}

/** A purchase order line drafted from an open purchase request line. */
function fromRequestLine(line: TOpenRequestLine): TLineDraft {
	return {
		key: crypto.randomUUID(),
		itemType: line.itemType,
		itemId: line.itemId ?? '',
		sku: line.sku ?? '',
		name: line.name,
		unit: line.unit,
		quantity: String(Number(line.quantity)),
		unitPrice: minorToRupiah(line.estimatedUnitPrice),
		specification: line.specification ?? '',
		purchaseRequestItemId: line.id,
		requestLabel: `${line.purchaseRequestCode ?? '—'} · ${line.name}`,
	};
}

/**
 * Create/edit form for a purchase order; totals are a preview, the server recomputes.
 *
 * @remarks
 * P7-6 form pattern (U-7b, F80): one searchable supplier picker, the app
 * date picker, Save always enabled with the checks shown on submit, and a
 * refused save kept on the form. `onSubmit` rejects with the server error.
 */
export function PurchaseOrderForm({
	order,
	fromRequestId,
	submitting,
	onSubmit,
	onCancel,
}: {
	order: TPurchaseOrderDetail | null;
	/** Prefills the open lines of this approved purchase request (new PO only). */
	fromRequestId?: string;
	submitting: boolean;
	onSubmit: (input: TPurchaseOrderInput) => Promise<unknown>;
	onCancel: () => void;
}) {
	const { t } = useTranslation(['procurement', 'common']);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [supplierId, setSupplierId] = useState(order?.supplierCompanyId ?? '');
	const [supplierPicId, setSupplierPicId] = useState(order?.supplierPicId ?? '');
	const [category, setCategory] = useState<TPurchaseCategory>(order?.category ?? 'hardware');
	const [subject, setSubject] = useState(order?.subject ?? '');
	const [orderDate, setOrderDate] = useState(order?.orderDate ?? todayBusinessDate());
	const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(order?.expectedDeliveryDate ?? '');
	const [supplierQuoteRef, setSupplierQuoteRef] = useState(order?.supplierQuoteRef ?? '');
	const [supplierQuoteDate, setSupplierQuoteDate] = useState(order?.supplierQuoteDate ?? '');
	const [projectName, setProjectName] = useState(order?.projectName ?? '');
	const [projectId, setProjectId] = useState<string | null>(order?.projectId ?? null);
	const [buyerPicName, setBuyerPicName] = useState(order?.buyerPicName ?? '');
	const [vatMode, setVatMode] = useState<TPoVatMode>(order?.vatMode ?? 'included');
	const [vatPercent, setVatPercent] = useState(String((order && order.vatMode !== 'none' ? order.vatRateBps : 1100) / 100));
	const [paymentTerms, setPaymentTerms] = useState(order?.paymentTerms ?? '');
	const [terms, setTerms] = useState(order?.terms ?? '');
	const [notes, setNotes] = useState(order?.notes ?? '');
	// ERP-0165: the letterhead it prints with. A new order stores the current
	// default explicitly, so changing the default later does not reprint it;
	// an existing order without one keeps printing with whatever is default.
	const letterheads = useQuery(letterheadsQueryOptions());
	const [pickedLetterheadId, setLetterheadId] = useState(order?.letterheadId ?? '');
	const letterheadId = pickedLetterheadId || (order ? '' : (letterheads.data?.find((row) => row.isDefault)?.id ?? ''));
	// A new order starts from the default term template, once it has loaded
	// (state adjusted during render, not in an effect).
	const termTemplates = useQuery(purchaseTermTemplatesQueryOptions());
	const [termTemplateId, setTermTemplateId] = useState('');
	const [templatePrefilled, setTemplatePrefilled] = useState(order !== null);
	if (!templatePrefilled && termTemplates.data) {
		setTemplatePrefilled(true);
		const template = termTemplates.data.find((row) => row.isDefault);
		if (template) {
			setTermTemplateId(template.id);
			setPaymentTerms((current) => current || (template.paymentTerms ?? ''));
			setTerms((current) => current || (template.terms ?? ''));
			setNotes((current) => current || (template.notes ?? ''));
		}
	}

	function applyTermTemplate(id: string) {
		const template = termTemplates.data?.find((row) => row.id === id);
		if (!template) return;
		setTermTemplateId(id);
		setPaymentTerms(template.paymentTerms ?? '');
		setTerms(template.terms ?? '');
		setNotes(template.notes ?? '');
		toast.success(t('procurement:po.termTemplateApplied', { name: template.name }));
	}
	const [lines, setLines] = useState<TLineDraft[]>(
		(order?.items ?? []).map((item) => ({
			key: crypto.randomUUID(),
			itemType: item.itemType,
			itemId: item.itemId ?? '',
			sku: item.sku,
			name: item.name,
			unit: item.unit,
			quantity: String(Number(item.quantity)),
			unitPrice: minorToRupiah(item.unitPrice),
			specification: item.specification ?? '',
			purchaseRequestItemId: item.purchaseRequestItemId,
			requestLabel: item.purchaseRequestCode,
		})),
	);
	const [requestSearch, setRequestSearch] = useState('');
	const [showRequests, setShowRequests] = useState(false);
	const deferredRequest = useDeferredValue(requestSearch.trim());
	const openLines = useQuery(openRequestLinesQueryOptions({ search: deferredRequest || undefined }, showRequests));
	const prefill = useQuery(openRequestLinesQueryOptions({ purchaseRequestId: fromRequestId }, !!fromRequestId && !order));
	const prefilled = useRef(false);
	useEffect(() => {
		if (prefilled.current || !prefill.data || prefill.data.length === 0) return;
		prefilled.current = true;
		const first = prefill.data[0]!;
		setLines((current) => [...current, ...prefill.data.map(fromRequestLine)]);
		setSubject((current) => current || first.purchaseRequestSubject.slice(0, 200));
		setProjectName((current) => current || (first.projectName ?? ''));
	}, [prefill.data]);
	const usedRequestLines = new Set(lines.map((line) => line.purchaseRequestItemId).filter(Boolean));
	const [itemSearch, setItemSearch] = useState('');
	const deferredItem = useDeferredValue(itemSearch.trim());
	const supplierPeople = useQuery(supplierPeopleQueryOptions(supplierId));
	const items = useQuery({
		queryKey: ['inventory', 'items', 'po-picker', deferredItem] as const,
		queryFn: () => listProducts({ search: deferredItem || undefined, activeOnly: true, limit: 20 }),
		enabled: deferredItem !== '',
	});

	const vatRateBps = Math.round(Number(vatPercent || '0') * 100);
	const lineTotals = lines.map((line) => Math.round((Math.round(Number(line.quantity) * 1000) * rupiahToMinor(line.unitPrice)) / 1000));
	const totals = previewPoTotals(lineTotals, vatMode, vatMode === 'none' ? 0 : vatRateBps);
	const patch = (key: string, value: Partial<TLineDraft>) =>
		setLines((current) => current.map((line) => (line.key === key ? { ...line, ...value } : line)));
	// FU6: the last purchase price of every item on the order, for the warnings.
	const lastPrices = useQuery(lastPurchasePricesQueryOptions(lines.map((line) => line.itemId)));
	const lastPriceOf = (itemId: string) => lastPrices.data?.find((row) => row.itemId === itemId);

	async function addItem(item: TProduct) {
		// FU6: a new line starts at the item's last purchase price, else its purchase price.
		const [last] = await getLastPurchasePrices([item.id]).catch(() => []);
		setLines((current) => [
			...current,
			{
				key: crypto.randomUUID(),
				itemType: item.productKind,
				itemId: item.id,
				sku: item.sku,
				name: item.name,
				unit: item.unitLabel,
				quantity: '1',
				unitPrice: minorToRupiah(last?.unitPrice ?? item.purchasePrice),
				specification: item.specification ?? '',
				purchaseRequestItemId: null,
				requestLabel: null,
			},
		]);
		setItemSearch('');
	}

	/** Maps a free-text request line to an item: name, SKU and unit come from the master. */
	function mapItem(key: string, item: TProduct) {
		patch(key, {
			itemType: item.productKind,
			itemId: item.id,
			sku: item.sku,
			name: item.name,
			unit: item.unitLabel,
			specification: item.specification ?? '',
		});
	}

	const unmapped = lines.some((line) => !line.itemId);

	const text = (value: string) => value.trim() || null;
	const fieldError = (id: string) => errors[id] && <FieldError>{errors[id]}</FieldError>;
	const invalid = (id: string) => (errors[id] ? true : undefined);
	const input = (id: string, label: string, value: string, set: (value: string) => void, props: React.ComponentProps<typeof Input> = {}) => (
		<Field data-invalid={invalid(id)}>
			<FieldLabel htmlFor={id} required={props.required} optional={!props.required}>
				{label}
			</FieldLabel>
			<Input id={id} value={value} aria-invalid={invalid(id)} onChange={(event) => set(event.target.value)} {...props} />
			{fieldError(id)}
		</Field>
	);
	const date = (id: string, label: string, value: string, set: (value: string) => void, options: { required?: boolean; min?: string } = {}) => (
		<Field data-invalid={invalid(id)}>
			<FieldLabel htmlFor={id} required={options.required} optional={!options.required}>
				{label}
			</FieldLabel>
			<DatePicker id={id} value={value} onChange={set} min={options.min} />
			{fieldError(id)}
		</Field>
	);

	function validate(): TFormErrors {
		const required = (label: string) => t('common:formError.required', { label });
		const next: TFormErrors = {};
		if (!supplierId) next['po-supplier'] = required(t('procurement:po.supplier'));
		if (!subject.trim()) next['po-subject'] = required(t('procurement:po.subject'));
		if (!orderDate) next['po-date'] = required(t('procurement:po.orderDate'));
		if (expectedDeliveryDate && orderDate && expectedDeliveryDate < orderDate)
			next['po-delivery'] = t('common:formError.dateOrder', { label: t('procurement:po.expectedDeliveryDate'), other: t('procurement:po.orderDate') });
		if (lines.length === 0) next['po-item-search'] = t('common:formError.emptyTable', { label: t('procurement:pr.itemLabel') });
		lines.forEach((line, index) => {
			const row = (label: string) => `${index + 1}. ${label}`;
			if (!line.itemId) next[`po-map-${line.key}`] = t('procurement:po.unmappedLine', { line: index + 1 });
			if (!(Number(line.quantity) > 0))
				next[`po-qty-${line.key}`] = t('procurement:form.quantityPositive', { label: row(t('procurement:po.quantity')) });
			if (line.unitPrice.trim() === '') next[`po-price-${line.key}`] = required(row(t('procurement:po.unitPrice')));
		});
		const rate = Number(vatPercent);
		if (vatMode !== 'none' && (vatPercent.trim() === '' || !(rate >= 0 && rate <= 100)))
			next['po-vat-rate'] = t('procurement:form.vatRateRange', { label: t('procurement:po.vatRate') });
		return next;
	}

	return (
		<form
			noValidate
			className='flex flex-col gap-6'
			onSubmit={async (event) => {
				event.preventDefault();
				setFormMessage(null);
				if (!acceptOrFocus(validate(), setErrors)) return;
				await onSubmit({
					supplierCompanyId: supplierId,
					supplierPicId: supplierPicId || null,
					category,
					subject: subject.trim(),
					orderDate,
					expectedDeliveryDate: expectedDeliveryDate || null,
					supplierQuoteRef: text(supplierQuoteRef),
					supplierQuoteDate: supplierQuoteDate || null,
					projectName: text(projectName),
					projectId,
					buyerPicName: text(buyerPicName),
					vatMode,
					vatRateBps: vatMode === 'none' ? null : vatRateBps,
					paymentTerms: text(paymentTerms),
					terms: text(terms),
					notes: text(notes),
					letterheadId: letterheadId || null,
					lines: lines.map((line) => ({
						itemType: line.itemType!,
						itemId: line.itemId,
						quantity: line.quantity,
						unitPrice: rupiahToMinor(line.unitPrice),
						specification: text(line.specification),
						purchaseRequestItemId: line.purchaseRequestItemId,
					})),
				}).catch((cause: unknown) => setFormMessage(causeMessage(cause, t('common:error.failed'))));
			}}
		>
			<RequiredLegend />
			<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
			<Card>
				<CardHeader>
					<CardTitle>{t('procurement:po.header')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup className='grid gap-4 sm:grid-cols-2'>
						<Field data-invalid={invalid('po-supplier')}>
							<FieldLabel htmlFor='po-supplier' required>
								{t('procurement:po.supplier')}
							</FieldLabel>
							<SupplierCombobox
								id='po-supplier'
								value={supplierId}
								initial={
									order?.supplierCompanyId
										? { id: order.supplierCompanyId, code: order.supplierSnapshot.code, name: order.supplierSnapshot.name }
										: null
								}
								invalid={Boolean(errors['po-supplier'])}
								onChange={(value) => {
									setSupplierId(value);
									setSupplierPicId('');
								}}
							/>
							{fieldError('po-supplier')}
						</Field>
						<Field>
							<FieldLabel htmlFor='po-supplier-pic' optional>
								{t('procurement:po.supplierPic')}
							</FieldLabel>
							<Select
								value={supplierPicId === '' ? 'none' : supplierPicId}
								onValueChange={(value: string | null) => setSupplierPicId(value == null || value === 'none' ? '' : value)}
							>
								<SelectTrigger id='po-supplier-pic' className='w-full' disabled={supplierId === ''}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='none'>{t('procurement:po.noPic')}</SelectItem>
									{(supplierPeople.data ?? []).map((person) => (
										<SelectItem key={person.id} value={person.id}>
											{person.name}
											{person.title ? ` (${person.title})` : ''}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel htmlFor='po-category' required>
								{t('procurement:po.category')}
							</FieldLabel>
							<Select
								value={category}
								onValueChange={(value: string | null) => setCategory(value as TPurchaseCategory)}
							>
								<SelectTrigger id='po-category' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{PURCHASE_CATEGORIES.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`procurement:category.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						{input('po-subject', t('procurement:po.subject'), subject, setSubject, { required: true, maxLength: 200 })}
						{date('po-date', t('procurement:po.orderDate'), orderDate, setOrderDate, { required: true })}
						{date('po-delivery', t('procurement:po.expectedDeliveryDate'), expectedDeliveryDate, setExpectedDeliveryDate, { min: orderDate })}
						{input('po-quote-ref', t('procurement:po.supplierQuoteRef'), supplierQuoteRef, setSupplierQuoteRef, { maxLength: 100 })}
						{date('po-quote-date', t('procurement:po.supplierQuoteDate'), supplierQuoteDate, setSupplierQuoteDate)}
						{input('po-project', t('procurement:po.projectName'), projectName, setProjectName, { maxLength: 200 })}
						<Field>
							<FieldLabel htmlFor='po-project-id' optional>
								{t('procurement:po.budgetProject')}
							</FieldLabel>
							<ProjectSelect id='po-project-id' value={projectId} onChange={setProjectId} />
						</Field>
						{input('po-buyer-pic', t('procurement:po.buyerPicName'), buyerPicName, setBuyerPicName, { maxLength: 120 })}
					</FieldGroup>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('procurement:po.lines')}</CardTitle>
				</CardHeader>
				<CardContent className='flex flex-col gap-4'>
					{lines.map((line, index) => (
						<div key={line.key} className='grid gap-3 rounded-md border p-3 sm:grid-cols-6'>
							<div className='flex items-center justify-between sm:col-span-6'>
								<span className='text-sm font-medium'>
									{index + 1}. {line.name}
									{line.sku ? ` · ${line.sku}` : ''}
									{line.requestLabel && (
										<span className='ml-2 rounded bg-muted px-1.5 py-0.5 text-xs font-normal text-muted-foreground'>
											{t('procurement:po.fromRequest', { request: line.requestLabel })}
										</span>
									)}
								</span>
								<Button type='button' variant='ghost' size='sm' onClick={() => setLines((current) => current.filter((row) => row.key !== line.key))}>
									{t('procurement:po.removeLine')}
								</Button>
							</div>
							{!line.itemId && (
								<div className='sm:col-span-6'>
									<ItemMapper id={`po-map-${line.key}`} error={errors[`po-map-${line.key}`]} onPick={(item) => mapItem(line.key, item)} />
								</div>
							)}
							<Field className='sm:col-span-6'>
								<FieldLabel htmlFor={`po-spec-${line.key}`} optional>{t('procurement:po.specification')}</FieldLabel>
								<Textarea
									id={`po-spec-${line.key}`}
									rows={2}
									maxLength={4000}
									value={line.specification}
									onChange={(event) => patch(line.key, { specification: event.target.value })}
								/>
							</Field>
							<Field className='sm:col-span-2' data-invalid={invalid(`po-qty-${line.key}`)}>
								<FieldLabel htmlFor={`po-qty-${line.key}`} required>
									{t('procurement:po.quantity')} ({line.unit})
								</FieldLabel>
								<Input
									id={`po-qty-${line.key}`}
									type='number'
									min='0.001'
									step='0.001'
									inputMode='decimal'
									aria-invalid={invalid(`po-qty-${line.key}`)}
									value={line.quantity}
									onChange={(event) => patch(line.key, { quantity: event.target.value })}
								/>
								{fieldError(`po-qty-${line.key}`)}
							</Field>
							<Field className='sm:col-span-2' data-invalid={invalid(`po-price-${line.key}`)}>
								<FieldLabel htmlFor={`po-price-${line.key}`} required>
									{t('procurement:po.unitPrice')}
								</FieldLabel>
								<MoneyInput
									id={`po-price-${line.key}`}
									aria-invalid={invalid(`po-price-${line.key}`)}
									value={line.unitPrice}
									onValueChange={(value) => patch(line.key, { unitPrice: value })}
								/>
								{fieldError(`po-price-${line.key}`)}
								<PriceHint line={line} last={lastPriceOf(line.itemId)} />
							</Field>
							<div className='flex flex-col justify-end text-right text-sm sm:col-span-2'>
								<span className='text-muted-foreground'>{t('procurement:po.lineTotal')}</span>
								<span className='font-medium'>{formatIdr(lineTotals[index] ?? 0)}</span>
							</div>
						</div>
					))}
					<div className='flex flex-col gap-2 rounded-md border border-dashed p-3'>
						<div className='flex items-center justify-between gap-2'>
							<span className='text-sm font-medium'>{t('procurement:po.fromRequests')}</span>
							<Button type='button' variant='outline' size='sm' onClick={() => setShowRequests((value) => !value)}>
								{showRequests ? t('procurement:po.hideRequests') : t('procurement:po.showRequests')}
							</Button>
						</div>
						{showRequests && (
							<>
								<Input
									id='po-request-search'
									type='search'
									aria-label={t('procurement:po.requestSearchHint')}
									placeholder={t('procurement:po.requestSearchHint')}
									value={requestSearch}
									onChange={(event) => setRequestSearch(event.target.value)}
								/>
								<ul className='flex max-h-64 flex-col overflow-y-auto rounded-md border'>
									{(openLines.data ?? [])
										.filter((line) => !usedRequestLines.has(line.id))
										.map((line) => (
											<li key={line.id}>
												<button
													type='button'
													className='flex w-full justify-between gap-4 px-3 py-2 text-left text-sm hover:bg-muted'
													onClick={() => setLines((current) => [...current, fromRequestLine(line)])}
												>
													<span>
														<span className='font-medium'>{line.name}</span>
														<span className='text-muted-foreground'>
															{' '}
															· {Number(line.quantity)} {line.unit} · {line.purchaseRequestCode ?? '—'} · {line.requestedByName ?? '—'}
														</span>
													</span>
													<span className='text-muted-foreground'>{line.itemId ? formatIdr(line.estimatedUnitPrice) : t('procurement:pr.freeText')}</span>
												</button>
											</li>
										))}
									{openLines.data?.filter((line) => !usedRequestLines.has(line.id)).length === 0 && (
										<li>
											<EmptyState title={t('procurement:po.noOpenRequests')} size='sm' />
										</li>
									)}
								</ul>
							</>
						)}
					</div>
					<Field className='flex flex-col gap-2 rounded-md border border-dashed p-3' data-invalid={invalid('po-item-search')}>
						<FieldLabel htmlFor='po-item-search'>{t('procurement:po.addItem')}</FieldLabel>
						{fieldError('po-item-search')}
						<InputGroup>
							<InputGroupAddon align='inline-start'>
								<Search aria-hidden='true' />
							</InputGroupAddon>
							<InputGroupInput
								id='po-item-search'
								type='search'
								placeholder={t('procurement:po.itemSearchHint')}
								aria-invalid={invalid('po-item-search')}
								value={itemSearch}
								onChange={(event) => setItemSearch(event.target.value)}
							/>
						</InputGroup>
						{deferredItem !== '' && (
							<ul className='flex max-h-56 flex-col overflow-y-auto rounded-md border'>
								{(items.data?.data ?? []).map((item) => (
									<li key={item.id}>
										<button
											type='button'
											className='flex w-full justify-between gap-4 px-3 py-2 text-left text-sm hover:bg-muted'
											onClick={() => void addItem(item)}
										>
											<span>
												<span className='font-medium'>{item.name}</span>
												<span className='text-muted-foreground'> · {item.sku}</span>
											</span>
											<span className='text-muted-foreground'>{formatIdr(item.purchasePrice)}</span>
										</button>
									</li>
								))}
							</ul>
						)}
					</Field>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('procurement:po.totalsAndTerms')}</CardTitle>
				</CardHeader>
				<CardContent className='grid gap-6 sm:grid-cols-2'>
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor='po-vat-mode' required>
								{t('procurement:po.vatMode')}
							</FieldLabel>
							<Select
								value={vatMode}
								onValueChange={(value: string | null) => setVatMode(value as TPoVatMode)}
							>
								<SelectTrigger id='po-vat-mode' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{PO_VAT_MODES.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`procurement:vatMode.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						{vatMode !== 'none' &&
							input('po-vat-rate', t('procurement:po.vatRate'), vatPercent, setVatPercent, {
								required: true,
								type: 'number',
								min: '0',
								max: '100',
								step: '0.01',
								inputMode: 'decimal',
							})}
						<Field>
							<FieldLabel htmlFor='po-payment' optional>{t('procurement:po.paymentTerms')}</FieldLabel>
							<Input id='po-payment' maxLength={500} value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} />
							<FieldDescription>{t('procurement:po.paymentTermsHint')}</FieldDescription>
						</Field>
					</FieldGroup>
					<dl className='flex flex-col gap-1 text-sm'>
						<div className='flex justify-between'>
							<dt>{t('procurement:po.subtotal')}</dt>
							<dd>{formatIdr(totals.subtotal)}</dd>
						</div>
						<div className='flex justify-between'>
							<dt>{t(`procurement:vatMode.${vatMode}`)}</dt>
							<dd>{formatIdr(totals.taxTotal)}</dd>
						</div>
						<div className='flex justify-between border-t pt-1 text-base font-bold'>
							<dt>{t('procurement:po.grandTotal')}</dt>
							<dd>{formatIdr(totals.grandTotal)}</dd>
						</div>
					</dl>
					<FieldGroup className='grid gap-4 sm:col-span-2 sm:grid-cols-2'>
						<Field>
							<FieldLabel htmlFor='po-letterhead' optional>{t('procurement:po.letterhead')}</FieldLabel>
							{letterheads.data && letterheads.data.length > 0 ? (
								<Select value={letterheadId} onValueChange={(value: string | null) => setLetterheadId(value ?? '')}>
									<SelectTrigger id='po-letterhead' className='w-full'>
										<SelectValue>
											{(value: string) =>
												letterheads.data.find((row) => row.id === value)?.name ??
												t('procurement:po.letterheadDefaultNamed', {
													name: letterheads.data.find((row) => row.isDefault)?.name ?? '—',
												})
											}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{letterheads.data.map((row) => (
											<SelectItem key={row.id} value={row.id}>
												{row.isDefault ? t('procurement:po.letterheadDefaultNamed', { name: row.name }) : row.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							) : (
								<p id='po-letterhead' className='text-sm text-muted-foreground'>
									{t('procurement:po.letterheadNone')}
								</p>
							)}
							<FieldDescription>{t('procurement:po.letterheadHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor='po-term-template' optional>{t('procurement:po.termTemplate')}</FieldLabel>
							<Select
								value={termTemplateId}
								onValueChange={(value: string | null) => value && applyTermTemplate(value)}
								disabled={!termTemplates.data?.length}
							>
								<SelectTrigger id='po-term-template' className='w-full'>
									<SelectValue placeholder={t('procurement:po.termTemplatePlaceholder')}>
										{(value: string) =>
											termTemplates.data?.find((row) => row.id === value)?.name ?? t('procurement:po.termTemplatePlaceholder')
										}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{(termTemplates.data ?? []).map((row) => (
										<SelectItem key={row.id} value={row.id}>
											{row.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<FieldDescription>{t('procurement:po.termTemplateHint')}</FieldDescription>
						</Field>
					</FieldGroup>
					<Field className='sm:col-span-2'>
						<FieldLabel htmlFor='po-terms' optional>{t('procurement:po.terms')}</FieldLabel>
						<Textarea id='po-terms' rows={5} maxLength={8000} value={terms} onChange={(event) => setTerms(event.target.value)} />
						<FieldDescription>{t('procurement:po.termsHint')}</FieldDescription>
					</Field>
					<Field className='sm:col-span-2'>
						<FieldLabel htmlFor='po-notes' optional>{t('procurement:po.notes')}</FieldLabel>
						<Textarea id='po-notes' rows={3} maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)} />
					</Field>
					<PoPlaceholderHelp />
				</CardContent>
				<CardFooter className='justify-end gap-2'>
					<Button type='button' variant='outline' onClick={onCancel}>
						{t('common:action.cancel')}
					</Button>
					{unmapped && <span className='self-center text-sm text-amber-600'>{t('procurement:po.unmappedHint')}</span>}
					<Button type='submit' disabled={submitting}>
						{submitting ? t('common:action.saving') : t('common:action.save')}
					</Button>
				</CardFooter>
			</Card>
		</form>
	);
}

/** Create-purchase-order dialog; `fromRequestId` prefills an approved request. */
export function PurchaseOrderCreateDialog({
	open,
	onOpenChange,
	fromRequestId,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	fromRequestId?: string;
}) {
	const { t } = useTranslation(['procurement', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [submitting, setSubmitting] = useState(false);
	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('procurement:pos.new')}
			className='sm:max-w-5xl'
		>
			<PurchaseOrderForm
				order={null}
				fromRequestId={fromRequestId}
				submitting={submitting}
				onCancel={() => onOpenChange(false)}
				onSubmit={async (input) => {
					setSubmitting(true);
					try {
						const created = await createPurchaseOrder(input);
						await queryClient.invalidateQueries({ queryKey: ['procurement'] });
						toast.success(t('procurement:pos.saved'));
						onOpenChange(false);
						void navigate({
							to: '/procurement/purchase-orders/$purchaseOrderId',
							params: { purchaseOrderId: created.id },
						});
					} finally {
						setSubmitting(false);
					}
				}}
			/>
		</FormDialog>
	);
}
