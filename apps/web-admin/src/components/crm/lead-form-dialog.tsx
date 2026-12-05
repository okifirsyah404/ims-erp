import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DateTimePicker } from '@ims-erp/ui/components/datetime-picker';
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { Plus, Search, Trash2, PackageOpen } from 'lucide-react';
import { CustomerQuickCreateDialog } from '@/components/crm/customer-quick-create-dialog';
import { RequiredLegend } from '@/components/form/field-label';
import { FormField } from '@/components/form/form-field';
import { EmptyState } from '@/components/empty-state';
import { MoneyInput } from '@/components/money-input';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { ApiError } from '@/lib/api-error';
import { customersQueryOptions, type TCustomer, type TCustomerCreated } from '@/lib/customer-api';
import { fromDateTimeInput, minorToRupiah, rupiahToMinor, toDateTimeInput } from '@/lib/format';
import { productsQueryOptions, type TProduct } from '@/lib/inventory-api';
import {
	LEAD_SOURCES,
	type TLead,
	type TLeadInput,
	type TLeadItemInput,
	type TLeadSource,
} from '@/lib/lead-api';

type TSelectedCustomer = Pick<TLeadCustomerLike, 'id' | 'name' | 'code' | 'companyName' | 'email' | 'phone'>;
type TLeadCustomerLike = {
	id: string;
	name: string;
	code: string;
	companyName: string | null;
	email: string | null;
	phone: string | null;
};

type TItemRow = TLeadItemInput & { key: string; label: string; sku: string; unitLabel: string };

const text = (value: string) => value.trim() || null;

/** `YYYY-MM-DD` of today, the earliest day the follow-up picker offers. */
function todayInput(): string {
	return toDateTimeInput(new Date().toISOString()).slice(0, 10);
}

/**
 * Create/edit dialog for a customer-first lead (WA-2, DB-4).
 *
 * @remarks
 * Two columns: customer, needs, items. Identity and contact data come from
 * the selected customer; a new customer is created in its own dialog and
 * selected on return. Item lines name a product, component or material.
 */
export function LeadFormDialog({
	lead,
	onClose,
	onSave,
}: {
	lead: TLead | null;
	onClose: () => void;
	onSave: (input: TLeadInput) => Promise<unknown>;
}) {
	const { t } = useTranslation(['crm', 'common']);
	const [customer, setCustomer] = useState<TSelectedCustomer | null>(
		lead?.customer
			? {
					id: lead.customer.id,
					name: lead.customer.name,
					code: lead.customer.code,
					companyName: lead.customer.companyName,
					email: lead.customer.email,
					phone: lead.customer.phone,
				}
			: null,
	);
	const [customerSearch, setCustomerSearch] = useState('');
	const deferredCustomer = useDeferredValue(customerSearch.trim());
	const [creatingCustomer, setCreatingCustomer] = useState(false);
	const [source, setSource] = useState<TLeadSource>(lead?.source ?? 'whatsapp');
	const [needs, setNeeds] = useState(lead?.needs ?? '');
	const [estimatedValue, setEstimatedValue] = useState(
		lead?.estimatedValue != null ? minorToRupiah(lead.estimatedValue) : '',
	);
	const [nextFollowUpAt, setNextFollowUpAt] = useState(toDateTimeInput(lead?.nextFollowUpAt ?? null));
	const [items, setItems] = useState<TItemRow[]>(
		(lead?.items ?? []).map((item) => ({
			key: item.id,
			productId: item.productId ?? '',
			productKind: item.productKind as TLeadItemInput['productKind'],
			quantity: Number(item.quantity),
			unitPrice: item.unitPrice,
			note: item.note,
			label: item.product?.name ?? '',
			sku: item.product?.sku ?? '',
			unitLabel: item.product?.unitLabel ?? '',
		})),
	);
	const [productSearch, setProductSearch] = useState('');
	const deferredProduct = useDeferredValue(productSearch.trim());
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	const customers = useQuery({
		...customersQueryOptions({ page: 1, limit: 10, status: 'active', search: deferredCustomer || undefined }),
		enabled: !customer && deferredCustomer.length > 0,
	});
	const products = useQuery({
		...productsQueryOptions({ search: deferredProduct || undefined, status: 'active', page: 1, limit: 8 }),
		enabled: deferredProduct.length > 0,
	});

	function pickCustomer(value: TCustomer | TCustomerCreated) {
		setCustomer({
			id: value.id,
			name: value.name,
			code: value.code,
			companyName: value.company?.name ?? null,
			email: value.account?.email ?? null,
			phone: value.phone,
		});
		setCustomerSearch('');
	}

	function addProduct(product: TProduct) {
		if (items.some((item) => item.productId === product.id)) return;
		setItems((current) => [
			...current,
			{
				key: crypto.randomUUID(),
				productId: product.id,
				productKind: product.productKind,
				quantity: 1,
				unitPrice: null,
				note: null,
				label: product.name,
				sku: product.sku,
				unitLabel: product.unitLabel,
			},
		]);
		setProductSearch('');
	}

	function patchItem(key: string, patch: Partial<TItemRow>) {
		setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
	}

	async function submit(event: React.FormEvent) {
		event.preventDefault();
		setFormMessage(null);
		if (!customer) {
			setFormMessage(t('crm:leads.customerRequired'));
			return;
		}
		const input: TLeadInput = {
			customerId: customer.id,
			source,
			needs: text(needs),
			estimatedValue: estimatedValue === '' ? null : rupiahToMinor(estimatedValue),
			nextFollowUpAt: fromDateTimeInput(nextFollowUpAt),
			items: items.map(({ key: _key, label: _label, sku: _sku, unitLabel: _unit, ...item }) => ({
				...item,
				quantity: Number(item.quantity),
			})),
		};
		setSubmitting(true);
		try {
			await onSave(input);
		} catch (cause) {
			const error = cause instanceof ApiError ? cause : null;
			if (error?.isNetworkError) setFormMessage(t('common:form.networkError'));
			else if (error?.ref) setFormMessage(t('common:form.serverError', { ref: error.ref }));
			else if (error && error.formErrors.length > 0) setFormMessage(error.formErrors.join(' '));
			else setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<>
			<Dialog open onOpenChange={(open) => !open && onClose()}>
				<ScrollDialogContent className='sm:max-w-3xl'>
					<form noValidate onSubmit={(event) => void submit(event)}>
						<DialogHeader>
							<DialogTitle>{lead ? t('crm:leads.edit') : t('crm:leads.new')}</DialogTitle>
							<RequiredLegend />
						</DialogHeader>
						<FieldGroup className='py-4'>
							{formMessage && <p className='text-sm text-destructive'>{formMessage}</p>}

							<FormField
								id='lead-customer-search'
								label={t('crm:lead.customer')}
								required
								description={t('crm:lead.customerHelp')}
							>
								{customer ? (
									<div className='flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm'>
										<div>
											<div className='font-medium'>{customer.name}</div>
											<div className='text-xs text-muted-foreground'>
												{[customer.code, customer.companyName, customer.email, customer.phone].filter(Boolean).join(' · ')}
											</div>
										</div>
										<Button type='button' size='sm' variant='outline' onClick={() => setCustomer(null)}>
											{t('crm:leads.changeCustomer')}
										</Button>
									</div>
								) : (
									<>
										<div className='flex gap-2'>
											<Input
												id='lead-customer-search'
												type='search'
												placeholder={t('crm:leads.searchCustomer')}
												value={customerSearch}
												onChange={(e) => setCustomerSearch(e.target.value)}
											/>
											<Button type='button' variant='outline' onClick={() => setCreatingCustomer(true)}>
												<Plus data-icon='inline-start' />
												{t('crm:leads.newCustomer')}
											</Button>
										</div>
										{deferredCustomer.length > 0 && (
											<div className='flex flex-col rounded-md border'>
												{(customers.data?.data ?? []).map((option) => (
													<button
														key={option.id}
														type='button'
														className='flex flex-col items-start px-3 py-2 text-left text-sm hover:bg-muted'
														onClick={() => pickCustomer(option)}
													>
														<span className='font-medium'>{option.name}</span>
														<span className='text-xs text-muted-foreground'>
															{[option.code, option.company?.name, option.account?.email, option.phone].filter(Boolean).join(' · ')}
														</span>
													</button>
												))}
												{customers.data?.data.length === 0 && (
													<p className='px-3 py-2 text-sm text-muted-foreground'>{t('crm:leads.noCustomers')}</p>
												)}
											</div>
										)}
									</>
								)}
							</FormField>

							<div className='grid gap-4 sm:grid-cols-2'>
								<FormField id='lead-source' label={t('crm:lead.source')} required description={t('crm:lead.sourceHelp')}>
									<Select value={source} onValueChange={(value: string | null) => value && setSource(value as TLeadSource)}>
										<SelectTrigger id='lead-source' className='w-full'>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{LEAD_SOURCES.map((value) => (
												<SelectItem key={value} value={value}>
													{t(`crm:leadSource.${value}`)}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</FormField>
								<FormField id='lead-follow-up' label={t('crm:lead.nextFollowUpAt')} optional description={t('crm:lead.nextFollowUpHelp')}>
									<DateTimePicker id='lead-follow-up' min={todayInput()} value={nextFollowUpAt} onChange={setNextFollowUpAt} />
								</FormField>
								<FormField id='lead-value' label={t('crm:lead.estimatedValue')} optional description={t('crm:lead.estimatedValueHelp')} className='sm:col-span-2'>
									<MoneyInput id='lead-value' value={estimatedValue} onValueChange={setEstimatedValue} />
								</FormField>
							</div>

							<FormField id='lead-needs' label={t('crm:lead.needs')} optional>
								<Textarea id='lead-needs' rows={3} maxLength={2000} value={needs} onChange={(e) => setNeeds(e.target.value)} />
							</FormField>

							<Field>
								<FieldLabel>{t('crm:leads.items')}</FieldLabel>
								<FieldDescription>{t('crm:leads.itemsHelp')}</FieldDescription>
								<div className='flex flex-col gap-2'>
									{items.map((item) => (
										<div key={item.key} className='grid gap-2 rounded-md border p-3 sm:grid-cols-[2fr_1fr_1fr_auto]'>
											<div className='text-sm'>
												<div className='font-medium'>{item.label}</div>
												<div className='text-xs text-muted-foreground'>
													{item.sku} · {t(`crm:leadItemKind.${item.productKind}`)} · {item.unitLabel}
												</div>
											</div>
											<Input
												type='number'
												min={0.001}
												step='0.001'
												placeholder={t('crm:leads.quantity')}
												aria-label={t('crm:leads.quantity')}
												value={item.quantity}
												onChange={(e) => patchItem(item.key, { quantity: Number(e.target.value) })}
											/>
											<MoneyInput
												aria-label={t('crm:lead.unitPrice')}
												value={item.unitPrice != null ? minorToRupiah(item.unitPrice) : ''}
												onValueChange={(value) => patchItem(item.key, { unitPrice: value === '' ? null : rupiahToMinor(value) })}
											/>
											<Button
												type='button'
												size='icon'
												variant='ghost'
												aria-label={t('common:action.delete')}
												onClick={() => setItems((current) => current.filter((row) => row.key !== item.key))}
											>
												<Trash2 />
											</Button>
										</div>
									))}
									<div className='flex gap-2'>
										<div className='relative flex-1'>
											<Search className='pointer-events-none absolute top-2.5 left-2 size-4 text-muted-foreground' />
											<Input
												className='pl-8'
												type='search'
												placeholder={t('crm:leads.searchProduct')}
												value={productSearch}
												onChange={(e) => setProductSearch(e.target.value)}
											/>
										</div>
									</div>
									{deferredProduct.length > 0 && (
										<div className='flex flex-col rounded-md border'>
											{(products.data?.data ?? []).map((product) => (
												<button
													key={product.id}
													type='button'
													className='flex flex-col items-start px-3 py-2 text-left text-sm hover:bg-muted'
													onClick={() => addProduct(product)}
												>
													<span className='font-medium'>{product.name}</span>
													<span className='text-xs text-muted-foreground'>
														{product.sku} · {t(`crm:leadItemKind.${product.productKind}`)}
													</span>
												</button>
											))}
										</div>
									)}
									{items.length === 0 && (
										<EmptyState icon={PackageOpen} title={t('crm:leads.noItems')} size='sm' />
									)}
								</div>
							</Field>
						</FieldGroup>
						<DialogFooter>
							<Button type='button' variant='outline' onClick={onClose}>
								{t('common:action.cancel')}
							</Button>
							<Button type='submit' disabled={submitting}>
								{submitting ? t('common:action.saving') : t('common:action.save')}
							</Button>
						</DialogFooter>
					</form>
				</ScrollDialogContent>
			</Dialog>
			{creatingCustomer && (
				<CustomerQuickCreateDialog
					onClose={() => setCreatingCustomer(false)}
					onCreated={(created) => {
						pickCustomer(created);
						setCreatingCustomer(false);
					}}
				/>
			)}
		</>
	);
}
