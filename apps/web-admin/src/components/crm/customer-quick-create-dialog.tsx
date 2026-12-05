import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { FormField } from '@/components/form/form-field';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { addCompanyAddress, addCustomerAddress, createCustomer, type TCustomerCreated } from '@/lib/customer-api';

/**
 * Minimal customer dialog used by the lead form (WA-2): a person, an optional
 * company and one primary address for each. The full two-step customer dialog
 * belongs to WA-3; this one returns the created customer to the picker.
 */
export function CustomerQuickCreateDialog({
	onClose,
	onCreated,
}: {
	onClose: () => void;
	onCreated: (customer: TCustomerCreated) => void;
}) {
	const { t } = useTranslation(['crm', 'common']);
	const queryClient = useQueryClient();
	const [name, setName] = useState('');
	const [email, setEmail] = useState('');
	const [phone, setPhone] = useState('');
	const [companyName, setCompanyName] = useState('');
	const [personAddress, setPersonAddress] = useState('');
	const [companyAddress, setCompanyAddress] = useState('');
	const [error, setError] = useState<string | null>(null);

	const save = useMutation({
		mutationFn: async () => {
			const customer = await createCustomer({
				companyId: null,
				newCompany: companyName.trim() ? { name: companyName.trim(), companyType: 'company' } : null,
				isOwner: Boolean(companyName.trim()),
				name: name.trim(),
				position: null,
				email: email.trim(),
				phone: phone.trim() || null,
				notes: null,
			});
			if (personAddress.trim()) {
				await addCustomerAddress(customer.id, {
					kind: 'residence',
					label: null,
					addressLine: personAddress.trim(),
					villageId: null,
					postalCode: null,
					isPrimary: true,
				});
			}
			if (customer.companyId && companyAddress.trim()) {
				await addCompanyAddress(customer.companyId, {
					kind: 'billing',
					label: null,
					contactName: customer.name,
					contactPhone: customer.phone,
					addressLine: companyAddress.trim(),
					villageId: null,
					postalCode: null,
					isPrimary: true,
				});
			}
			return customer;
		},
		onSuccess: async (customer) => {
			await queryClient.invalidateQueries({ queryKey: ['crm', 'customers'] });
			onCreated(customer);
		},
		onError: (cause) => setError(cause instanceof Error ? cause.message : t('common:error.failed')),
	});

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-xl'>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						setError(null);
						save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('crm:leads.newCustomer')}</DialogTitle>
					</DialogHeader>
					<FieldGroup className='py-4'>
						{error && <p className='text-sm text-destructive'>{error}</p>}
						<div className='grid gap-4 sm:grid-cols-2'>
							<FormField id='quick-customer-name' label={t('crm:customer.name')} required>
								<Input id='quick-customer-name' required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
							</FormField>
							<FormField id='quick-customer-email' label={t('crm:customer.email')} required description={t('crm:customer.emailAccountHint')}>
								<Input id='quick-customer-email' type='email' required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
							</FormField>
							<FormField id='quick-customer-phone' label={t('crm:customer.phone')} optional>
								<Input id='quick-customer-phone' maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} />
							</FormField>
							<FormField id='quick-customer-company' label={t('crm:customer.company')} optional>
								<Input id='quick-customer-company' maxLength={200} value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
							</FormField>
						</div>
						<FormField id='quick-person-address' label={t('crm:customer.addressLine')} optional>
							<Input id='quick-person-address' maxLength={500} value={personAddress} onChange={(e) => setPersonAddress(e.target.value)} />
						</FormField>
						{companyName.trim() && (
							<FormField id='quick-company-address' label={t('crm:customer.companyAddress')} optional>
								<Input id='quick-company-address' maxLength={500} value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} />
							</FormField>
						)}
						<FieldDescription>{t('crm:leads.newCustomerHint')}</FieldDescription>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={save.isPending || !name.trim() || !email.trim()}>
							{save.isPending ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
