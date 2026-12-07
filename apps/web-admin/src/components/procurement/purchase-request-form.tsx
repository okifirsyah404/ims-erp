import { MoneyInput } from '@/components/money-input';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { Input } from '@ims-erp/ui/components/input';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { formatIdr, minorToRupiah, rupiahToMinor, todayBusinessDate } from '@/lib/format';
import {
	createPurchaseRequest,
	requestableItemsQueryOptions,
	type TPurchaseRequestDetail,
	type TPurchaseRequestInput,
	type TRequestableItem,
} from '@/lib/procurement-api';
import type { TProductKind } from '@/lib/inventory-api';
import { FormDialog } from '@/components/form/form-dialog';
import { toast } from '@/components/toast';

type TLineDraft = {
	key: string;
	/** Empty for a free-text line. */
	itemType: TProductKind | null;
	itemId: string;
	sku: string;
	name: string;
	unit: string;
	quantity: string;
	price: string;
	specification: string;
	notes: string;
};

const blankText = (): TLineDraft => ({
	key: crypto.randomUUID(),
	itemType: null,
	itemId: '',
	sku: '',
	name: '',
	unit: '',
	quantity: '1',
	price: '',
	specification: '',
	notes: '',
});

/**
 * Create/edit form for a purchase request: items of the master or free text
 * (name + unit) that purchasing maps to an item on the purchase order.
 * Estimates are a preview; the server recomputes them.
 *
 * @remarks
 * P7-6 form pattern (U-7b): Save stays enabled, the form checks itself on
 * submit and a refused save stays on the form. `onSubmit` rejects with the
 * server error.
 */
export function PurchaseRequestForm({
	request,
	submitting,
	onSubmit,
	onCancel,
}: {
	request: TPurchaseRequestDetail | null;
	submitting: boolean;
	onSubmit: (input: TPurchaseRequestInput) => Promise<unknown>;
	onCancel: () => void;
}) {
	const { t } = useTranslation(['procurement', 'common']);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [subject, setSubject] = useState(request?.subject ?? '');
	const [justification, setJustification] = useState(request?.justification ?? '');
	const [projectName, setProjectName] = useState(request?.projectName ?? '');
	const [requestDate, setRequestDate] = useState(request?.requestDate ?? todayBusinessDate());
	const [neededBy, setNeededBy] = useState(request?.neededBy ?? '');
	const [lines, setLines] = useState<TLineDraft[]>(
		(request?.lines ?? []).map((line) => ({
			key: crypto.randomUUID(),
			itemType: line.itemType,
			itemId: line.itemId ?? '',
			sku: line.sku ?? '',
			name: line.name,
			unit: line.unit,
			quantity: String(Number(line.quantity)),
			price: minorToRupiah(line.estimatedUnitPrice),
			specification: line.specification ?? '',
			notes: line.notes ?? '',
		})),
	);
	const [itemSearch, setItemSearch] = useState('');
	const deferredItem = useDeferredValue(itemSearch.trim());
	// Requesters hold no `product:read`: the request module serves the search.
	const items = useQuery(requestableItemsQueryOptions(deferredItem));

	const lineTotals = lines.map((line) =>
		Math.round((Math.round(Number(line.quantity || '0') * 1000) * rupiahToMinor(line.price || '0')) / 1000),
	);
	const total = lineTotals.reduce((sum, value) => sum + value, 0);
	const patch = (key: string, value: Partial<TLineDraft>) =>
		setLines((current) => current.map((line) => (line.key === key ? { ...line, ...value } : line)));

	function addItem(item: TRequestableItem) {
		setLines((current) => [
			...current,
			{
				key: crypto.randomUUID(),
				itemType: item.itemType,
				itemId: item.id,
				sku: item.sku,
				name: item.name,
				unit: item.unitLabel,
				quantity: '1',
				price: minorToRupiah(item.purchasePrice),
				specification: item.specification ?? '',
				notes: '',
			},
		]);
		setItemSearch('');
	}

	const text = (value: string) => value.trim() || null;

	function validate(): TFormErrors {
		const required = (label: string) => t('common:formError.required', { label });
		const next: TFormErrors = {};
		if (!subject.trim()) next['pr-subject'] = required(t('procurement:pr.subject'));
		if (!requestDate) next['pr-date'] = required(t('procurement:pr.requestDate'));
		if (neededBy && requestDate && neededBy < requestDate)
			next['pr-needed-by'] = t('common:formError.dateOrder', { label: t('procurement:pr.neededBy'), other: t('procurement:pr.requestDate') });
		if (lines.length === 0) next['pr-item-search'] = t('common:formError.emptyTable', { label: t('procurement:pr.itemLabel') });
		lines.forEach((line, index) => {
			const row = (label: string) => `${index + 1}. ${label}`;
			if (!line.itemId && !line.name.trim()) next[`pr-name-${line.key}`] = required(row(t('procurement:pr.itemName')));
			if (!line.itemId && !line.unit.trim()) next[`pr-unit-${line.key}`] = required(row(t('procurement:pr.unit')));
			if (!(Number(line.quantity) > 0))
				next[`pr-qty-${line.key}`] = t('procurement:form.quantityPositive', { label: row(t('procurement:po.quantity')) });
		});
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
				if (!acceptOrFocus(validate(), setErrors)) return;
				await onSubmit({
					subject: subject.trim(),
					justification: text(justification),
					projectName: text(projectName),
					requestDate,
					neededBy: neededBy || null,
					lines: lines.map((line) => ({
						itemType: line.itemId ? line.itemType : null,
						itemId: line.itemId || null,
						name: line.itemId ? null : text(line.name),
						unit: line.itemId ? null : text(line.unit),
						quantity: line.quantity,
						estimatedUnitPrice: line.price.trim() === '' ? null : rupiahToMinor(line.price),
						specification: text(line.specification),
						notes: text(line.notes),
					})),
				}).catch((cause: unknown) => setFormMessage(causeMessage(cause, t('common:error.failed'))));
			}}
		>
			<RequiredLegend />
			<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
			<Card>
				<CardHeader>
					<CardTitle>{t('procurement:pr.header')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup className='grid gap-4 sm:grid-cols-2'>
						<Field className='sm:col-span-2' data-invalid={invalid('pr-subject')}>
							<FieldLabel htmlFor='pr-subject' required>
								{t('procurement:pr.subject')}
							</FieldLabel>
							<Input
								id='pr-subject'
								maxLength={200}
								aria-invalid={invalid('pr-subject')}
								value={subject}
								onChange={(event) => setSubject(event.target.value)}
							/>
							{fieldError('pr-subject')}
						</Field>
						<Field className='sm:col-span-2'>
							<FieldLabel htmlFor='pr-justification' optional>{t('procurement:pr.justification')}</FieldLabel>
							<Textarea
								id='pr-justification'
								rows={3}
								maxLength={4000}
								value={justification}
								onChange={(event) => setJustification(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor='pr-project' optional>{t('procurement:po.projectName')}</FieldLabel>
							<Input id='pr-project' maxLength={200} value={projectName} onChange={(event) => setProjectName(event.target.value)} />
						</Field>
						<Field data-invalid={invalid('pr-date')}>
							<FieldLabel htmlFor='pr-date' required>
								{t('procurement:pr.requestDate')}
							</FieldLabel>
							<DatePicker id='pr-date' required value={requestDate} onChange={setRequestDate} />
							{fieldError('pr-date')}
						</Field>
						<Field data-invalid={invalid('pr-needed-by')}>
							<FieldLabel htmlFor='pr-needed-by' optional>{t('procurement:pr.neededBy')}</FieldLabel>
							<DatePicker id='pr-needed-by' min={requestDate} value={neededBy} onChange={setNeededBy} />
							{fieldError('pr-needed-by')}
						</Field>
					</FieldGroup>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('procurement:pr.lines')}</CardTitle>
				</CardHeader>
				<CardContent className='flex flex-col gap-4'>
					{lines.map((line, index) => (
						<div key={line.key} className='grid gap-3 rounded-md border p-3 sm:grid-cols-6'>
							<div className='flex items-center justify-between sm:col-span-6'>
								<span className='text-sm font-medium'>
									{index + 1}. {line.itemId ? `${line.name} · ${line.sku}` : t('procurement:pr.freeText')}
								</span>
								<Button
									type='button'
									variant='ghost'
									size='sm'
									onClick={() => setLines((current) => current.filter((row) => row.key !== line.key))}
								>
									{t('procurement:po.removeLine')}
								</Button>
							</div>
							{!line.itemId && (
								<>
									<Field className='sm:col-span-4' data-invalid={invalid(`pr-name-${line.key}`)}>
										<FieldLabel htmlFor={`pr-name-${line.key}`} required>
											{t('procurement:pr.itemName')}
										</FieldLabel>
										<Input
											id={`pr-name-${line.key}`}
											aria-invalid={invalid(`pr-name-${line.key}`)}
											maxLength={300}
											value={line.name}
											onChange={(event) => patch(line.key, { name: event.target.value })}
										/>
										{fieldError(`pr-name-${line.key}`)}
									</Field>
									<Field className='sm:col-span-2' data-invalid={invalid(`pr-unit-${line.key}`)}>
										<FieldLabel htmlFor={`pr-unit-${line.key}`} required>
											{t('procurement:pr.unit')}
										</FieldLabel>
										<Input
											id={`pr-unit-${line.key}`}
											aria-invalid={invalid(`pr-unit-${line.key}`)}
											maxLength={32}
											placeholder='pcs'
											value={line.unit}
											onChange={(event) => patch(line.key, { unit: event.target.value })}
										/>
										{fieldError(`pr-unit-${line.key}`)}
									</Field>
								</>
							)}
							<Field className='sm:col-span-6'>
								<FieldLabel htmlFor={`pr-spec-${line.key}`} optional>{t('procurement:po.specification')}</FieldLabel>
								<Textarea
									id={`pr-spec-${line.key}`}
									rows={2}
									maxLength={4000}
									value={line.specification}
									onChange={(event) => patch(line.key, { specification: event.target.value })}
								/>
							</Field>
							<Field className='sm:col-span-2' data-invalid={invalid(`pr-qty-${line.key}`)}>
								<FieldLabel htmlFor={`pr-qty-${line.key}`} required>
									{t('procurement:po.quantity')}
									{line.unit ? ` (${line.unit})` : ''}
								</FieldLabel>
								<Input
									id={`pr-qty-${line.key}`}
									type='number'
									min='0.001'
									step='0.001'
									inputMode='decimal'
									aria-invalid={invalid(`pr-qty-${line.key}`)}
									value={line.quantity}
									onChange={(event) => patch(line.key, { quantity: event.target.value })}
								/>
								{fieldError(`pr-qty-${line.key}`)}
							</Field>
							<Field className='sm:col-span-2'>
								<FieldLabel htmlFor={`pr-price-${line.key}`} optional>{t('procurement:pr.estimatedUnitPrice')}</FieldLabel>
								<MoneyInput
									id={`pr-price-${line.key}`}
									value={line.price}
									onValueChange={(value) => patch(line.key, { price: value })}
								/>
							</Field>
							<div className='flex flex-col justify-end text-right text-sm sm:col-span-2'>
								<span className='text-muted-foreground'>{t('procurement:pr.estimatedTotal')}</span>
								<span className='font-medium'>{formatIdr(lineTotals[index] ?? 0)}</span>
							</div>
							<Field className='sm:col-span-6'>
								<FieldLabel htmlFor={`pr-notes-${line.key}`} optional>{t('procurement:po.notes')}</FieldLabel>
								<Input
									id={`pr-notes-${line.key}`}
									maxLength={1000}
									value={line.notes}
									onChange={(event) => patch(line.key, { notes: event.target.value })}
								/>
							</Field>
						</div>
					))}
					<Field className='flex flex-col gap-2 rounded-md border border-dashed p-3' data-invalid={invalid('pr-item-search')}>
						<FieldLabel htmlFor='pr-item-search'>{t('procurement:po.addItem')}</FieldLabel>
						{fieldError('pr-item-search')}
						<Input
							id='pr-item-search'
							type='search'
							aria-invalid={invalid('pr-item-search')}
							placeholder={t('procurement:po.itemSearchHint')}
							value={itemSearch}
							onChange={(event) => setItemSearch(event.target.value)}
						/>
						{deferredItem !== '' && (
							<ul className='flex max-h-56 flex-col overflow-y-auto rounded-md border'>
								{(items.data ?? []).map((item) => (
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
											<span className='text-muted-foreground'>{formatIdr(item.purchasePrice)}</span>
										</button>
									</li>
								))}
							</ul>
						)}
						<div>
							<Button type='button' variant='outline' size='sm' onClick={() => setLines((current) => [...current, blankText()])}>
								{t('procurement:pr.addFreeText')}
							</Button>
						</div>
						<FieldDescription>{t('procurement:pr.freeTextHint')}</FieldDescription>
					</Field>
					<div className='flex justify-end text-base font-bold'>
						{t('procurement:pr.estimatedTotal')}: {formatIdr(total)}
					</div>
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

/** Create-purchase-request dialog; opened from the list page. */
export function PurchaseRequestCreateDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['procurement', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [submitting, setSubmitting] = useState(false);
	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('procurement:prs.new')}
			className='sm:max-w-4xl'
		>
			<PurchaseRequestForm
				request={null}
				submitting={submitting}
				onCancel={() => onOpenChange(false)}
				onSubmit={async (input) => {
					setSubmitting(true);
					try {
						const created = await createPurchaseRequest(input);
						await queryClient.invalidateQueries({
							queryKey: ['procurement', 'purchase-requests'],
						});
						toast.success(t('procurement:prs.saved'));
						onOpenChange(false);
						void navigate({
							to: '/procurement/purchase-requests/$purchaseRequestId',
							params: { purchaseRequestId: created.id },
						});
					} finally {
						setSubmitting(false);
					}
				}}
			/>
		</FormDialog>
	);
}
