import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLegend, FieldSet } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { CountryPhoneField } from '@/components/form/country-phone-field';
import { CODE_PATTERN, EMAIL_PATTERN } from '@/components/crm/customer-form-dialog';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { focusControl } from '@/lib/form-validation';
import {
	COMPANY_TYPES,
	CUSTOMER_STATUSES,
	customersQueryOptions,
	type TCompany,
	type TCompanyInput,
	type TCompanyType,
	type TCustomerStatus,
} from '@/lib/customer-api';

const NO_OWNER = 'none';

type TCompanyErrors = Partial<Record<'company-code' | 'company-name' | 'company-email' | 'company-phone', string>>;

/**
 * Create/edit dialog for a customer company (ERP-0114): a data record with
 * no account of its own, grouped into identity, contact and management.
 *
 * @remarks
 * The owner is one of the company's contacts and is chosen on edit only (a
 * new company has no contacts yet; a person created with a new company
 * becomes its owner). Moving ownership turns the previous owner into staff.
 * The server normalises the code (upper case) and the phone (E.164).
 */
export function CompanyFormDialog({
	company,
	submitting,
	onClose,
	onSave,
}: {
	company: TCompany | null;
	submitting: boolean;
	onClose: () => void;
	onSave: (input: TCompanyInput) => void;
}) {
	const { t } = useTranslation(['crm', 'common']);
	const [code, setCode] = useState(company?.code ?? '');
	const [companyType, setCompanyType] = useState<TCompanyType>(company?.companyType ?? 'company');
	const [name, setName] = useState(company?.name ?? '');
	const [legalName, setLegalName] = useState(company?.legalName ?? '');
	const [taxId, setTaxId] = useState(company?.taxId ?? '');
	const [email, setEmail] = useState(company?.email ?? '');
	const [phone, setPhone] = useState(company?.phone ?? '');
	const [website, setWebsite] = useState(company?.website ?? '');
	const [status, setStatus] = useState<TCustomerStatus>(company?.status ?? 'active');
	const [ownerId, setOwnerId] = useState(company?.ownerCustomerId ?? NO_OWNER);
	const [notes, setNotes] = useState(company?.notes ?? '');
	const contacts = useQuery({
		...customersQueryOptions({ page: 1, limit: 100, companyId: company?.id }),
		enabled: Boolean(company),
	});

	const text = (value: string) => value.trim() || null;
	const [errors, setErrors] = useState<TCompanyErrors>({});
	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, message]) => (message ? [{ id, text: message }] : []));

	function validate(): TCompanyErrors {
		const next: TCompanyErrors = {};
		const required = (label: string) => t('common:formError.required', { label });
		const invalid = (label: string) => t('common:formError.invalidFormat', { label });
		if (company && !code.trim()) next['company-code'] = required(t('crm:customer.code'));
		else if (code.trim() && !CODE_PATTERN.test(code.trim())) next['company-code'] = invalid(t('crm:customer.code'));
		if (!name.trim()) next['company-name'] = required(t('crm:customer.name'));
		if (email.trim() && !EMAIL_PATTERN.test(email.trim())) next['company-email'] = invalid(t('crm:customer.email'));
		const phoneInput = document.getElementById('company-phone') as HTMLInputElement | null;
		if (phoneInput?.validity.customError) next['company-phone'] = invalid(t('crm:customer.phone'));
		return next;
	}

	return (
		<FormDialog
			open
			onOpenChange={(open) => !open && onClose()}
			title={company ? t('crm:customers.editCompany') : t('crm:customers.newCompany')}
			className='sm:max-w-2xl'
		>
				<form
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						const found = validate();
						setErrors(found);
						const first = Object.keys(found)[0];
						if (first) return focusControl(first);
						onSave({
							// Empty on create: the server generates the code.
							code: code.trim() || undefined,
							companyType,
							name: name.trim(),
							legalName: text(legalName),
							taxId: text(taxId),
							email: text(email),
							phone: phone || null,
							website: text(website),
							notes: text(notes),
							...(company ? { status, ownerCustomerId: ownerId === NO_OWNER ? null : ownerId } : {}),
						});
					}}
				>
					<FieldGroup className='py-2'>
						<RequiredLegend />
						<FormErrorSummary items={summary} />
						<FieldSet>
							<FieldLegend>{t('crm:customers.section.identity')}</FieldLegend>
							<div className='grid gap-4 sm:grid-cols-3'>
								<Field data-invalid={errors['company-code'] ? true : undefined}>
									<FieldLabel htmlFor='company-code' required={!!company} optional={!company}>
										{t('crm:customer.code')}
									</FieldLabel>
									<Input
										id='company-code'
										maxLength={32}
										className='uppercase'
										aria-invalid={errors['company-code'] ? true : undefined}
										value={code}
										onChange={(event) => setCode(event.target.value)}
									/>
									{errors['company-code'] ? (
										<FieldError>{errors['company-code']}</FieldError>
									) : (
										<FieldDescription>
											{company ? t('crm:customer.codeHint') : t('crm:customer.codeAutoHint')}
										</FieldDescription>
									)}
								</Field>
								<Field className='sm:col-span-2'>
									<FieldLabel htmlFor='company-type' required>{t('crm:customer.customerType')}</FieldLabel>
									<Select
										value={companyType}
										onValueChange={(value: string | null) => setCompanyType((value ?? 'company') as TCompanyType)}
									>
										<SelectTrigger id='company-type' className='w-full'>
											<SelectValue>{(value: TCompanyType) => t(`crm:customerType.${value}`)}</SelectValue>
										</SelectTrigger>
										<SelectContent>
											{COMPANY_TYPES.map((type) => (
												<SelectItem key={type} value={type}>
													{t(`crm:customerType.${type}`)}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</Field>
							</div>
							<div className='grid gap-4 sm:grid-cols-2'>
								<Field data-invalid={errors['company-name'] ? true : undefined}>
									<FieldLabel htmlFor='company-name' required>
										{t('crm:customer.name')}
									</FieldLabel>
									<Input
										id='company-name'
										maxLength={200}
										aria-invalid={errors['company-name'] ? true : undefined}
										value={name}
										onChange={(event) => setName(event.target.value)}
									/>
									{errors['company-name'] && <FieldError>{errors['company-name']}</FieldError>}
								</Field>
								<Field>
									<FieldLabel htmlFor='company-legal-name' optional>
										{t('crm:customer.legalName')}
									</FieldLabel>
									<Input
										id='company-legal-name'
										maxLength={200}
										value={legalName}
										onChange={(event) => setLegalName(event.target.value)}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor='company-tax-id' optional>
										{t('crm:customer.taxId')}
									</FieldLabel>
									<Input
										id='company-tax-id'
										inputMode='numeric'
										maxLength={25}
										value={taxId}
										onChange={(event) => setTaxId(event.target.value)}
									/>
									<FieldDescription>{t('crm:customer.taxIdHint')}</FieldDescription>
								</Field>
							</div>
						</FieldSet>

						<FieldSet>
							<FieldLegend>{t('crm:customers.section.contact')}</FieldLegend>
							<div className='grid gap-4 sm:grid-cols-2'>
								<Field data-invalid={errors['company-email'] ? true : undefined}>
									<FieldLabel htmlFor='company-email' optional>
										{t('crm:customer.email')}
									</FieldLabel>
									<Input
										id='company-email'
										type='email'
										maxLength={254}
										aria-invalid={errors['company-email'] ? true : undefined}
										value={email}
										onChange={(event) => setEmail(event.target.value)}
									/>
									{errors['company-email'] && <FieldError>{errors['company-email']}</FieldError>}
								</Field>
								<Field data-invalid={errors['company-phone'] ? true : undefined}>
									<FieldLabel htmlFor='company-phone' optional>
										{t('crm:customer.phone')}
									</FieldLabel>
									<CountryPhoneField
										id='company-phone'
										defaultValue={company?.phone}
										required={false}
										onChange={setPhone}
									/>
									{errors['company-phone'] && <FieldError>{errors['company-phone']}</FieldError>}
								</Field>
								<Field className='sm:col-span-2'>
									<FieldLabel htmlFor='company-website' optional>
										{t('crm:customer.website')}
									</FieldLabel>
									<Input
										id='company-website'
										type='url'
										inputMode='url'
										maxLength={200}
										value={website}
										onChange={(event) => setWebsite(event.target.value)}
									/>
								</Field>
							</div>
						</FieldSet>

						<FieldSet>
							<FieldLegend>{t('crm:customers.section.management')}</FieldLegend>
							{company && (
								<div className='grid gap-4 sm:grid-cols-2'>
									<Field>
										<FieldLabel htmlFor='company-owner' optional>
											{t('crm:customer.owner')}
										</FieldLabel>
										<Select value={ownerId} onValueChange={(value: string | null) => setOwnerId(value ?? NO_OWNER)}>
											<SelectTrigger id='company-owner' className='w-full'>
												<SelectValue>
													{(value: string) =>
														value === NO_OWNER
															? t('crm:customer.noOwner')
															: (contacts.data?.data.find((person) => person.id === value)?.name ??
																company.owner?.name ??
																value)
													}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												<SelectItem value={NO_OWNER}>{t('crm:customer.noOwner')}</SelectItem>
												{(contacts.data?.data ?? []).map((person) => (
													<SelectItem key={person.id} value={person.id}>
														{person.code} - {person.name}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
										<FieldDescription>{t('crm:customer.ownerHint')}</FieldDescription>
									</Field>
									<Field>
										<FieldLabel htmlFor='company-status' required>{t('crm:customer.status')}</FieldLabel>
										<Select
											value={status}
											onValueChange={(value: string | null) => setStatus((value ?? 'active') as TCustomerStatus)}
										>
											<SelectTrigger id='company-status' className='w-full'>
												<SelectValue>{(value: TCustomerStatus) => t(`crm:customerStatus.${value}`)}</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{CUSTOMER_STATUSES.map((value) => (
													<SelectItem key={value} value={value}>
														{t(`crm:customerStatus.${value}`)}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</Field>
								</div>
							)}
							<Field>
								<FieldLabel htmlFor='company-notes' optional>
									{t('crm:customer.notes')}
								</FieldLabel>
								<Textarea
									id='company-notes'
									rows={2}
									maxLength={2000}
									value={notes}
									onChange={(event) => setNotes(event.target.value)}
								/>
							</Field>
						</FieldSet>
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
		</FormDialog>
	);
}
