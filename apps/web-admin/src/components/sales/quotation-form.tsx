import { MoneyInput } from '@/components/money-input';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import {
	FieldLabel as ChoiceLabel,
	Field,
	FieldContent,
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLegend,
	FieldSet,
	FieldTitle,
} from '@ims-erp/ui/components/field';
import { RadioGroup, RadioGroupItem } from '@ims-erp/ui/components/radio-group';
import { CustomerCombobox } from '@/components/crm/customer-combobox';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { focusControl } from '@/lib/form-validation';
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
import { Info, Search } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { OptionCombobox, type TComboOption } from '@/components/form/option-combobox';
import { PROJECT_KIND_HINT, PROJECT_KIND_ICON, PROJECT_KIND_LABEL } from '@/components/projects/project-kind-meta';
import { PROJECT_KINDS, projectsQueryOptions, type TProjectKind } from '@/lib/project-api';
import { customerQueryOptions } from '@/lib/customer-api';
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
 *
 * P7-6 form pattern (U-7a, F6/F7): Save is never disabled for empty fields;
 * a submit checks the form, lists the problems on top, shows each under its
 * field and moves the cursor to the first one. A server refusal arrives as
 * `formMessage` and stays on the form.
 */
export function QuotationForm({
	quotation,
	initialCustomerId,
	initialProjectId,
	leadId,
	initialTicket,
	defaultTerms,
	submitting,
	formMessage = null,
	onSubmit,
	onCancel,
}: {
	quotation: TQuotationDetail | null;
	initialCustomerId?: string;
	/** BE-3-6: a renewal SPH (licence contract) names the contract's project. */
	initialProjectId?: string;
	leadId?: string;
	/** B-31: a new SPH for a paid ticket: title and one service line prefilled, the ticket linked. */
	initialTicket?: { id: string; title: string; lineName: string; unitPriceMinor: number };
	defaultTerms: string | null;
	submitting: boolean;
	/** The last server refusal, shown at the top of the form. */
	formMessage?: string | null;
	onSubmit: (input: TQuotationInput & { leadId?: string | null }) => void;
	onCancel: () => void;
}) {
	const { t } = useTranslation(['sales', 'projects', 'common']);
	const [customerId, setCustomerId] = useState(quotation?.customerId ?? initialCustomerId ?? '');
	// BE-3-6: the kind of the project the order runs as, and an optional existing project to join.
	const [projectKind, setProjectKind] = useState<TProjectKind>(quotation?.projectKind ?? 'with_installation');
	const [projectId, setProjectId] = useState(quotation?.projectId ?? initialProjectId ?? '');
	const [title, setTitle] = useState(quotation?.title ?? initialTicket?.title ?? '');
	const [heading, setHeading] = useState(quotation?.heading ?? '');
	const [attention, setAttention] = useState(quotation?.attention ?? '');
	const [quotationDate, setQuotationDate] = useState(quotation?.quotationDate ?? todayBusinessDate());
	const [validUntil, setValidUntil] = useState(
		quotation?.validUntil ?? addDays(quotation?.quotationDate ?? todayBusinessDate(), DEFAULT_VALIDITY_DAYS),
	);
	// Follows the quotation date until the user picks a date themselves.
	const [validUntilTouched, setValidUntilTouched] = useState(!!quotation?.validUntil);
	const [errors, setErrors] = useState<Record<string, string>>({});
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
	const deferredItemSearch = useDeferredValue(itemSearch.trim());

	const customer = useQuery({ ...customerQueryOptions(customerId), enabled: customerId !== '' });
	const items = useQuery({
		queryKey: ['inventory', 'items', 'quotation-picker', deferredItemSearch] as const,
		queryFn: () => listProducts({ search: deferredItemSearch || undefined, activeOnly: true, limit: 20 }),
		enabled: deferredItemSearch !== '',
	});

	const chosen = customer.data;

	// The customer's live projects a renewal or an add-on can join (WA-10-3).
	const customerProjects = useQuery({
		...projectsQueryOptions({ customerId, status: 'active', limit: 100 }),
		enabled: customerId !== '',
	});
	const projectRows = customerProjects.data?.data ?? [];
	const projectOptions: TComboOption[] = projectRows.map((project) => ({
		id: project.id,
		label: project.code,
		hint: `${project.title} · ${t(PROJECT_KIND_LABEL[project.kind])}`,
	}));
	// A saved SPH keeps showing its project even when it is no longer listed.
	if (projectId && quotation?.project?.id === projectId && !projectOptions.some((option) => option.id === projectId)) {
		projectOptions.unshift({ id: projectId, label: quotation.project.code, hint: t(PROJECT_KIND_LABEL[quotation.project.kind]) });
	}
	const pickedProject = projectOptions.find((option) => option.id === projectId) ?? null;

	function pickProject(id: string) {
		setProjectId(id);
		// The kind follows the picked project; the user may still change it.
		const project = projectRows.find((row) => row.id === id);
		if (project) setProjectKind(project.kind);
	}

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

	/** The form's own checks, in field order (the first one gets the cursor). */
	function validate(): Record<string, string> {
		const next: Record<string, string> = {};
		const required = (label: string) => t('common:formError.required', { label });
		if (!customerId) next['quotation-customer'] = required(t('sales:quotation.customer'));
		if (!title.trim()) next['quotation-title'] = required(t('sales:quotation.title'));
		if (!quotationDate) next['quotation-date'] = required(t('sales:quotation.date'));
		if (!validUntil) next['quotation-valid-until'] = required(t('sales:quotation.validUntil'));
		else if (quotationDate && validUntil < quotationDate) {
			next['quotation-valid-until'] = t('common:formError.dateOrder', { label: t('sales:quotation.validUntil'), other: t('sales:quotation.date') });
		}
		lines.forEach((line, index) => {
			const of = (label: string) => `${label} (${t('sales:form.lineNumber', { number: index + 1 })})`;
			if (!line.name.trim()) next[`line-name-${line.key}`] = required(of(t('sales:line.name')));
			if (!(Number(line.quantity) > 0)) {
				next[`line-qty-${line.key}`] = line.quantity.trim()
					? t('common:formError.min', { label: of(t('sales:line.quantity')), min: '0.001' })
					: required(of(t('sales:line.quantity')));
			}
			if (line.unitPrice === '') next[`line-price-${line.key}`] = required(of(t('sales:line.unitPrice')));
		});
		if (lines.length === 0) next['quotation-item-search'] = t('sales:form.noLines');
		if (vatDiffers && !vatReason.trim()) next['quotation-vat-reason'] = required(t('sales:quotation.vatReason'));
		schedule.forEach((term, index) => {
			if (!term.label.trim()) next[`schedule-label-${term.key}`] = required(`${t('sales:form.scheduleLabel')} ${index + 1}`);
			if (!(Number(term.percent) > 0)) next[`schedule-percent-${term.key}`] = required(`${t('sales:form.schedulePercent')} ${index + 1}`);
		});
		if (!scheduleValid && schedule.length > 0 && schedule.every((term) => Number(term.percent) > 0)) {
			next[`schedule-percent-${schedule[0]!.key}`] = t('sales:form.scheduleSum', { percent: scheduleTotal / 100 });
		}
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).map(([id, text]) => ({ id, text }));

	function addCustomLine() {
		setLines((current) => [
			...current,
			{ key: newKey(), itemType: null, itemId: null, sku: null, name: '', specification: '', unit: 'paket', quantity: '1', unitPrice: '', discount: '', discountMode: 'amount', discountPercent: '' },
		]);
	}

	return (
		<form
			noValidate
			className='flex flex-col gap-6'
			onSubmit={(event) => {
				event.preventDefault();
				const found = validate();
				setErrors(found);
				const first = Object.keys(found)[0];
				if (first) return focusControl(first);
				onSubmit({
					customerId,
					// The billed company is the chosen person's (a contact of it), if any.
					companyId: chosen ? chosen.companyId : (quotation?.companyId ?? null),
					leadId: quotation ? quotation.leadId : (leadId ?? null),
					projectKind,
					projectId: projectId || null,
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
			<RequiredLegend />
			<FormErrorSummary items={summary} formMessage={formMessage} />
			<Card>
				<CardHeader>
					<CardTitle>{t('sales:form.project')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldSet>
						<FieldLegend variant='label'>
							{t('projects:field.kind')} <span className='text-destructive' aria-hidden='true'>*</span>
						</FieldLegend>
						<RadioGroup
							aria-label={t('projects:field.kind')}
							value={projectKind}
							onValueChange={(value) => setProjectKind(value as TProjectKind)}
							className='grid gap-3 sm:grid-cols-2'
						>
							{PROJECT_KINDS.map((kind) => {
								const Icon = PROJECT_KIND_ICON[kind];
								return (
									<ChoiceLabel key={kind} htmlFor={`quotation-kind-${kind}`}>
										<Field orientation='horizontal'>
											<Icon className='mt-0.5 size-5 shrink-0 text-muted-foreground' aria-hidden='true' />
											<FieldContent>
												<FieldTitle>{t(PROJECT_KIND_LABEL[kind])}</FieldTitle>
												<FieldDescription>{t(PROJECT_KIND_HINT[kind])}</FieldDescription>
											</FieldContent>
											<RadioGroupItem value={kind} id={`quotation-kind-${kind}`} />
										</Field>
									</ChoiceLabel>
								);
							})}
						</RadioGroup>
					</FieldSet>
				</CardContent>
			</Card>
			<Card>
				<CardHeader>
					<CardTitle>{t('sales:form.customer')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup className='grid gap-4 sm:grid-cols-2'>
						<Field data-invalid={errors['quotation-customer'] ? true : undefined}>
							<FieldLabel htmlFor='quotation-customer' required>
								{t('sales:quotation.customer')}
							</FieldLabel>
							<CustomerCombobox
								id='quotation-customer'
								required
								invalid={Boolean(errors['quotation-customer'])}
								value={customerId}
								onChange={(next) => {
									// Another customer's project cannot be joined.
									if (next !== customerId) setProjectId('');
									setCustomerId(next);
								}}
								placeholder={t('sales:form.customerSearchHint')}
							/>
							{errors['quotation-customer'] && <FieldError>{errors['quotation-customer']}</FieldError>}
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
						<Field className='sm:col-span-2'>
							<FieldLabel htmlFor='quotation-project' optional>
								{t('sales:form.existingProject')}
							</FieldLabel>
							<OptionCombobox
								id='quotation-project'
								options={projectOptions}
								value={projectId}
								onChange={pickProject}
								disabled={customerId === ''}
								placeholder={t('sales:form.newProjectForDeal')}
								emptyLabel={t('sales:form.noLiveProjects')}
							/>
							<FieldDescription>
								{customerId === '' ? t('sales:form.existingProjectPickCustomer') : t('sales:form.existingProjectHint')}
							</FieldDescription>
							{pickedProject && (
								<p className='flex items-start gap-2 rounded-md border bg-muted/40 p-2 text-sm' role='status'>
									<Info className='mt-0.5 size-4 shrink-0 text-muted-foreground' aria-hidden='true' />
									{t('sales:form.joinsProject', { code: pickedProject.label })}
								</p>
							)}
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
						<Field className='sm:col-span-2' data-invalid={errors['quotation-title'] ? true : undefined}>
							<FieldLabel htmlFor='quotation-title' required>
								{t('sales:quotation.title')}
							</FieldLabel>
							<Input
								id='quotation-title'
								maxLength={200}
								aria-invalid={errors['quotation-title'] ? true : undefined}
								value={title}
								onChange={(e) => setTitle(e.target.value)}
							/>
							{errors['quotation-title'] && <FieldError>{errors['quotation-title']}</FieldError>}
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
						<Field data-invalid={errors['quotation-date'] ? true : undefined}>
							<FieldLabel htmlFor='quotation-date' required>
								{t('sales:quotation.date')}
							</FieldLabel>
							<DatePicker
								id='quotation-date'
								required
								value={quotationDate}
								onChange={(value) => {
									setQuotationDate(value);
									if (value && (!validUntilTouched || validUntil < value)) setValidUntil(addDays(value, DEFAULT_VALIDITY_DAYS));
								}}
							/>
							{errors['quotation-date'] && <FieldError>{errors['quotation-date']}</FieldError>}
						</Field>
						<Field data-invalid={errors['quotation-valid-until'] ? true : undefined}>
							<FieldLabel htmlFor='quotation-valid-until' required>{t('sales:quotation.validUntil')}</FieldLabel>
							<DatePicker
								id='quotation-valid-until'
								min={quotationDate}
								required
								value={validUntil}
								onChange={(value) => {
									setValidUntil(value);
									setValidUntilTouched(true);
								}}
							/>
							{errors['quotation-valid-until'] ? (
								<FieldError>{errors['quotation-valid-until']}</FieldError>
							) : (
								<FieldDescription>{t('sales:form.validUntilHint')}</FieldDescription>
							)}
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
					{lines.length === 0 && !errors['quotation-item-search'] && <p className='text-sm text-muted-foreground'>{t('sales:form.noLines')}</p>}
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
							<Field className='sm:col-span-6' data-invalid={errors[`line-name-${line.key}`] ? true : undefined}>
								<FieldLabel htmlFor={`line-name-${line.key}`} required>
									{t('sales:line.name')}
								</FieldLabel>
								<Input
									id={`line-name-${line.key}`}
									maxLength={300}
									aria-invalid={errors[`line-name-${line.key}`] ? true : undefined}
									value={line.name}
									onChange={(e) => patchLine(line.key, { name: e.target.value })}
								/>
								{errors[`line-name-${line.key}`] && <FieldError>{errors[`line-name-${line.key}`]}</FieldError>}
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
							<Field data-invalid={errors[`line-qty-${line.key}`] ? true : undefined}>
								<FieldLabel htmlFor={`line-qty-${line.key}`} required>
									{t('sales:line.quantity')}
								</FieldLabel>
								<Input
									id={`line-qty-${line.key}`}
									type='number'
									aria-invalid={errors[`line-qty-${line.key}`] ? true : undefined}
									min='0.001'
									step='0.001'
									inputMode='decimal'
									value={line.quantity}
									onChange={(e) => patchLine(line.key, { quantity: e.target.value })}
								/>
								{errors[`line-qty-${line.key}`] && <FieldError>{errors[`line-qty-${line.key}`]}</FieldError>}
							</Field>
							<Field>
								<FieldLabel htmlFor={`line-unit-${line.key}`} required>
									{t('sales:line.unit')}
								</FieldLabel>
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
							<Field className='sm:col-span-2' data-invalid={errors[`line-price-${line.key}`] ? true : undefined}>
								<FieldLabel htmlFor={`line-price-${line.key}`} required>
									{t('sales:line.unitPrice')}
								</FieldLabel>
								<MoneyInput
									id={`line-price-${line.key}`}
									aria-invalid={errors[`line-price-${line.key}`] ? true : undefined}
									value={line.unitPrice}
									onValueChange={(value) => patchLine(line.key, { unitPrice: value })}
								/>
								{errors[`line-price-${line.key}`] && <FieldError>{errors[`line-price-${line.key}`]}</FieldError>}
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

					<div
						className='flex flex-col gap-2 rounded-md border border-dashed p-3'
						data-invalid={errors['quotation-item-search'] ? true : undefined}
					>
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
								aria-invalid={errors['quotation-item-search'] ? true : undefined}
								onChange={(e) => setItemSearch(e.target.value)}
							/>
						</InputGroup>
						{errors['quotation-item-search'] && <FieldError>{errors['quotation-item-search']}</FieldError>}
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
							<Field data-invalid={errors['quotation-vat-reason'] ? true : undefined}>
								<FieldLabel htmlFor='quotation-vat-reason' required>
									{t('sales:quotation.vatReason')}
								</FieldLabel>
								<Textarea
									id='quotation-vat-reason'
									maxLength={500}
									aria-invalid={errors['quotation-vat-reason'] ? true : undefined}
									value={vatReason}
									onChange={(e) => setVatReason(e.target.value)}
								/>
								{errors['quotation-vat-reason'] ? (
									<FieldError>{errors['quotation-vat-reason']}</FieldError>
								) : (
									<FieldDescription>{t('sales:quotation.vatReasonHint')}</FieldDescription>
								)}
							</Field>
						)}
						<div className='flex flex-col gap-2'>
							<span className='text-sm font-medium'>{t('sales:quotation.schedule')}</span>
							{schedule.map((term) => (
								<div key={term.key} className='flex flex-col gap-1'>
								<div className='flex gap-2'>
									<Input
										id={`schedule-label-${term.key}`}
										aria-label={t('sales:form.scheduleLabel')}
										placeholder={t('sales:form.scheduleLabel')}
										aria-invalid={errors[`schedule-label-${term.key}`] ? true : undefined}
										maxLength={60}
										value={term.label}
										onChange={(e) =>
											setSchedule((rows) =>
												rows.map((row) => (row.key === term.key ? { ...row, label: e.target.value } : row)),
											)
										}
									/>
									<Input
										id={`schedule-percent-${term.key}`}
										aria-label={t('sales:form.schedulePercent')}
										type='number'
										className='w-28'
										aria-invalid={errors[`schedule-percent-${term.key}`] ? true : undefined}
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
								{errors[`schedule-label-${term.key}`] && <FieldError>{errors[`schedule-label-${term.key}`]}</FieldError>}
								{errors[`schedule-percent-${term.key}`] && <FieldError>{errors[`schedule-percent-${term.key}`]}</FieldError>}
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
					<Button type='submit' disabled={submitting}>
						{submitting ? t('common:action.saving') : t('common:action.save')}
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
	projectId,
	leadId,
	ticketId,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	customerId?: string;
	/** BE-3-6: the project a renewal or add-on joins (licence renewal). */
	projectId?: string;
	leadId?: string;
	ticketId?: string;
}) {
	const { t } = useTranslation(['sales', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [submitting, setSubmitting] = useState(false);
	const [formMessage, setFormMessage] = useState<string | null>(null);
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
				initialProjectId={projectId}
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
				formMessage={formMessage}
				onCancel={() => onOpenChange(false)}
				onSubmit={async (input) => {
					setSubmitting(true);
					setFormMessage(null);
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
						setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
					} finally {
						setSubmitting(false);
					}
				}}
			/>
		</FormDialog>
	);
}
