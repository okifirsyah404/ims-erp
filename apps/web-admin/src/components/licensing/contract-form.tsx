import { MoneyInput } from '@/components/money-input';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardFooter } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { CustomerCombobox } from '@/components/crm/customer-combobox';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { minorToRupiah, rupiahToMinor } from '@/lib/format';
import {
	applicationsQueryOptions,
	BILLING_CYCLES,
	createContract,
	type TBillingCycle,
	type TContractInput,
	type TLicenseContract,
} from '@/lib/license-api';
import { salesOrdersQueryOptions } from '@/lib/sales-order-api';
import { FormDialog } from '@/components/form/form-dialog';
import { toast } from '@/components/toast';

/**
 * The draft contract form (new and edit). Customers come from the searchable
 * customer picker; applications are the active ones (plus the draft's own);
 * sales orders are narrowed to the picked customer.
 *
 * @remarks
 * P7-6 pattern (U-7c, F54): customer and application are required and
 * checked on submit (the button is never disabled for empty fields), errors
 * are worded under each field and summed up at the top, and a refused save
 * stays on the form: `onSubmit` rejects with the server error.
 */
export function ContractForm({
	initial,
	submitLabel,
	onSubmit,
	onCancel,
}: {
	initial?: TLicenseContract;
	submitLabel: string;
	onSubmit: (input: TContractInput) => Promise<void>;
	onCancel: () => void;
}) {
	const { t } = useTranslation(['licensing', 'common']);
	const applications = useQuery(applicationsQueryOptions(true));
	const orders = useQuery(salesOrdersQueryOptions({ limit: 100 }));
	const [customerId, setCustomerId] = useState(initial?.customerId ?? '');
	const [applicationId, setApplicationId] = useState(initial?.licenseApplicationId ?? '');
	const [packageName, setPackageName] = useState(initial?.packageName ?? '');
	const [salesOrderId, setSalesOrderId] = useState(initial?.orderId ?? '');
	const [startDate, setStartDate] = useState(initial?.startDate ?? '');
	const [endDate, setEndDate] = useState(initial?.endDate ?? '');
	const [billingCycle, setBillingCycle] = useState<TBillingCycle>(initial?.billingCycle ?? 'annual');
	const [value, setValue] = useState(initial ? minorToRupiah(initial.contractValue) : '');
	const [notes, setNotes] = useState(initial?.notes ?? '');
	const [busy, setBusy] = useState(false);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const pickable = (applications.data ?? []).filter((app) => app.status === 'active' || app.id === initial?.licenseApplicationId);
	const customerOrders = (orders.data?.data ?? []).filter((order) => order.customerId === customerId && order.status !== 'cancelled');

	function validate(): TFormErrors {
		const required = (label: string) => t('common:formError.required', { label });
		return {
			'contract-customer': customerId ? undefined : required(t('licensing:field.customer')),
			'contract-application': applicationId ? undefined : required(t('licensing:field.application')),
			'contract-end':
				startDate && endDate && endDate < startDate
					? t('common:formError.dateOrder', { label: t('licensing:field.endDate'), other: t('licensing:field.startDate') })
					: undefined,
		};
	}

	return (
		<form
			noValidate
			onSubmit={async (event) => {
				event.preventDefault();
				setFormMessage(null);
				if (!acceptOrFocus(validate(), setErrors)) return;
				setBusy(true);
				try {
					await onSubmit({
						customerId,
						licenseApplicationId: applicationId,
						packageName: packageName.trim() || null,
						orderId: salesOrderId || null,
						startDate: startDate || null,
						endDate: endDate || null,
						billingCycle,
						contractValue: rupiahToMinor(value),
						notes: notes.trim() || null,
					});
				} catch (cause) {
					setFormMessage(causeMessage(cause, t('common:error.failed')));
				} finally {
					setBusy(false);
				}
			}}
		>
			<Card>
				<CardContent className='flex flex-col gap-4'>
					<RequiredLegend />
					<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
					<FieldGroup className='grid gap-4 sm:grid-cols-2'>
						<FormField id='contract-customer' label={t('licensing:field.customer')} required error={errors['contract-customer']}>
							<CustomerCombobox
								id='contract-customer'
								placeholder={t('licensing:pick.customer')}
								invalid={Boolean(errors['contract-customer'])}
								value={customerId}
								onChange={(next) => {
									setCustomerId(next);
									setSalesOrderId('');
								}}
							/>
						</FormField>
						<FormField id='contract-application' label={t('licensing:field.application')} required error={errors['contract-application']}>
							<Select
								value={applicationId === '' ? 'none' : applicationId}
								onValueChange={(value: string | null) => setApplicationId(value === 'none' || value == null ? '' : value)}
							>
								<SelectTrigger id='contract-application' className='w-full' aria-invalid={Boolean(errors['contract-application'])}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='none'>{t('licensing:pick.application')}</SelectItem>
									{pickable.map((app) => (
										<SelectItem key={app.id} value={app.id}>
											{app.code} — {app.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						<FormField id='contract-package' label={t('licensing:field.package')} optional>
							<Input id='contract-package' maxLength={200} value={packageName} onChange={(event) => setPackageName(event.target.value)} />
						</FormField>
						<FormField
							id='contract-order'
							label={t('licensing:field.salesOrder')}
							optional
							description={customerId ? undefined : t('licensing:field.salesOrderHint')}
						>
							<Select
								disabled={!customerId}
								value={salesOrderId === '' ? 'none' : salesOrderId}
								onValueChange={(value: string | null) => setSalesOrderId(value === 'none' || value == null ? '' : value)}
							>
								<SelectTrigger id='contract-order' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='none'>{t('licensing:pick.noOrder')}</SelectItem>
									{customerOrders.map((order) => (
										<SelectItem key={order.id} value={order.id}>
											{order.code} — {order.title}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						<FormField id='contract-start' label={t('licensing:field.startDate')} optional>
							<DatePicker id='contract-start' value={startDate} onChange={setStartDate} />
						</FormField>
						<FormField
							id='contract-end'
							label={t('licensing:field.endDate')}
							optional
							description={t('licensing:field.endDateHint')}
							error={errors['contract-end']}
						>
							<DatePicker id='contract-end' min={startDate || undefined} value={endDate} onChange={setEndDate} />
						</FormField>
						<FormField id='contract-cycle' label={t('licensing:field.billingCycle')} required>
							<Select
								value={billingCycle}
								onValueChange={(value: string | null) => setBillingCycle(value as TBillingCycle)}
							>
								<SelectTrigger id='contract-cycle' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{BILLING_CYCLES.map((cycle) => (
										<SelectItem key={cycle} value={cycle}>
											{t(`licensing:cycle.${cycle}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						<FormField id='contract-value' label={t('licensing:field.valueRp')} optional>
							<MoneyInput id='contract-value' value={value} onValueChange={setValue} />
						</FormField>
						<FormField id='contract-notes' label={t('licensing:field.notes')} optional className='sm:col-span-2'>
							<Textarea id='contract-notes' rows={3} maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)} />
						</FormField>
					</FieldGroup>
				</CardContent>
				<CardFooter className='justify-end gap-2'>
					<Button type='button' variant='outline' onClick={onCancel}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={busy}>
						{submitLabel}
					</Button>
				</CardFooter>
			</Card>
		</form>
	);
}

/** Create-license-contract dialog. */
export function ContractCreateDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['licensing', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('licensing:contracts.new')}
			description={t('licensing:contracts.formHint')}
			className='sm:max-w-3xl'
		>
			<ContractForm
				submitLabel={t('licensing:contracts.submit')}
				onCancel={() => onOpenChange(false)}
				onSubmit={async (input) => {
					// A refusal rejects; the form keeps it on screen (P7-6).
					const created = await createContract(input);
					await queryClient.invalidateQueries({ queryKey: ['licenses'] });
					toast.success(t('licensing:contracts.created'));
					onOpenChange(false);
					void navigate({
						to: '/subscription/$contractId',
						params: { contractId: created.id },
					});
				}}
			/>
		</FormDialog>
	);
}
