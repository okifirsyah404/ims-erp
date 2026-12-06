import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { RoleCheckboxes } from '@/components/admin/role-checkboxes';
import { CountryPhoneField } from '@/components/form/country-phone-field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { toast } from '@/components/toast';
import { createEmployee, SELECTABLE_EMPLOYMENT_TYPES, type TEmploymentType, type TFreelanceRateType, type TPlacement, type TWorkType, WORK_TYPES } from '@/lib/hr-api';
import { rupiahToMinor } from '@/lib/format';
import { focusControl } from '@/lib/form-validation';
import { FreelanceRateFields, PlacementField } from '@/components/hr/placement-fields';
import { useActiveOrganizationId } from '@/lib/use-active-organization';
import { useGrantableOrgRoles } from '@/lib/use-caller-org-roles';

/** A loose email shape check; the server validates the address for real. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Field errors of the dialog, by control id. */
type TCreateErrors = Partial<Record<'employee-full-name' | 'employee-email' | 'employee-role-first', string>>;

/**
 * Invite-first employee creation in a dialog on the employee list (ERP-0034;
 * the former `/hr/employees/new` page, replaced on owner request).
 *
 * @remarks
 * One submit creates the invitation (the email becomes the login) and the
 * employee record, which also opens the draft employment agreement
 * (ERP-0121). The employee code is reserved server-side (EMP series). The
 * backend resolves the tenant from the request's organization context, and
 * `organizationId` in the body must match it, so the active organization is
 * sent. Mounted only while open, so every opening starts empty.
 *
 * U-14: the organization roles are checkboxes (several roles per person, like
 * the role dialog of `/admin/users`) over the roles the caller may grant, with
 * **no default**: at least one must be ticked, so nobody silently gets a role
 * nobody picked (finding S2). A role only means something inside an
 * organization, so company-level employees get none. The form follows the
 * P7-6 pattern: `*` on required fields, Save never disabled, the errors worded
 * under each field and summed up at the top.
 */
export function EmployeeCreateDialog({ onClose }: { onClose: () => void }) {
	const { t } = useTranslation(['hr', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const organizationId = useActiveOrganizationId();
	const { roles: grantableRoles } = useGrantableOrgRoles(organizationId);
	const askRoles = Boolean(organizationId) && grantableRoles.length > 0;

	const [fullName, setFullName] = useState('');
	const [email, setEmail] = useState('');
	const [phone, setPhone] = useState('');
	const [nationalId, setNationalId] = useState('');
	const [employmentType, setEmploymentType] = useState<TEmploymentType>('permanent');
	const [workType, setWorkType] = useState<TWorkType>('onsite');
	const [placement, setPlacement] = useState<TPlacement>('office');
	const [rateType, setRateType] = useState<TFreelanceRateType>('daily');
	const [dailyRate, setDailyRate] = useState('');
	const freelance = employmentType === 'freelance';
	const [hireDate, setHireDate] = useState('');
	const [roles, setRoles] = useState<string[]>([]);
	const [errors, setErrors] = useState<TCreateErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	// A role the caller can no longer grant (the ladder is still loading or the
	// organization changed) is never sent.
	const pickedRoles = roles.filter((role) => grantableRoles.includes(role as never));

	function validate(): TCreateErrors {
		const next: TCreateErrors = {};
		if (!fullName.trim()) next['employee-full-name'] = t('common:formError.required', { label: t('hr:form.fullName') });
		if (!email.trim()) next['employee-email'] = t('common:formError.required', { label: t('hr:form.email') });
		else if (!EMAIL_SHAPE.test(email.trim())) next['employee-email'] = t('common:formError.invalidFormatExample', { label: t('hr:form.email'), example: 'nama@perusahaan.co.id' });
		if (askRoles && pickedRoles.length === 0) next['employee-role-first'] = t('hr:form.rolesRequired');
		return next;
	}

	const save = useMutation({
		mutationFn: () =>
			createEmployee({
				fullName: fullName.trim(),
				email: email.trim(),
				organizationId,
				// Without an organization the backend treats a role list as an
				// org invite and rejects it, so only send it when scoped.
				organizationRoles: organizationId ? pickedRoles : undefined,
				phone: phone || null,
				nationalId: nationalId.trim() || null,
				employmentType,
				workType,
				placement,
				freelanceRateType: freelance ? rateType : null,
				freelanceDailyRate: freelance && rateType === 'daily' && dailyRate ? rupiahToMinor(dailyRate) : null,
				hireDate: hireDate || null,
			}),
		onSuccess: async (employee) => {
			toast.success(t('hr:form.created', { code: employee.employeeCode }));
			await queryClient.invalidateQueries({ queryKey: ['hr', 'employees'] });
			onClose();
			void navigate({ to: '/hr/employees/$employeeId', params: { employeeId: employee.id } });
		},
		// Kept on the form, not only in a toast that disappears (RF-17).
		onError: (error: Error) => setFormMessage(error.message),
	});

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<FormDialog open onOpenChange={(next) => !next && onClose()} title={t('hr:form.newEmployee')} description={t('hr:form.newEmployeeDescription')} className='sm:max-w-2xl'>
			<form
				noValidate
				onSubmit={(event) => {
					event.preventDefault();
					setFormMessage(null);
					const found = validate();
					setErrors(found);
					const first = Object.keys(found)[0];
					if (first) {
						focusControl(first);
						return;
					}
					save.mutate();
				}}
			>
				<FieldGroup className='py-4'>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />
					<div className='grid gap-4 sm:grid-cols-2'>
						<Field data-invalid={errors['employee-full-name'] ? true : undefined}>
							<FieldLabel htmlFor='employee-full-name' required>
								{t('hr:form.fullName')}
							</FieldLabel>
							<Input
								id='employee-full-name'
								maxLength={200}
								autoComplete='name'
								aria-invalid={Boolean(errors['employee-full-name'])}
								value={fullName}
								onChange={(event) => setFullName(event.target.value)}
							/>
							{errors['employee-full-name'] && <FieldError>{errors['employee-full-name']}</FieldError>}
						</Field>
						<Field data-invalid={errors['employee-email'] ? true : undefined}>
							<FieldLabel htmlFor='employee-email' required>
								{t('hr:form.email')}
							</FieldLabel>
							<Input
								id='employee-email'
								type='email'
								autoComplete='email'
								aria-invalid={Boolean(errors['employee-email'])}
								value={email}
								onChange={(event) => setEmail(event.target.value)}
							/>
							{errors['employee-email'] ? <FieldError>{errors['employee-email']}</FieldError> : <FieldDescription>{t('hr:form.emailHint')}</FieldDescription>}
						</Field>
						<Field>
							<FieldLabel htmlFor='employee-phone' optional>
								{t('hr:form.phone')}
							</FieldLabel>
							<CountryPhoneField id='employee-phone' required={false} onChange={setPhone} />
						</Field>
						<Field>
							<FieldLabel htmlFor='employee-nik' optional>
								{t('hr:form.nationalId')}
							</FieldLabel>
							<Input id='employee-nik' inputMode='numeric' maxLength={32} value={nationalId} onChange={(event) => setNationalId(event.target.value)} />
						</Field>
						<Field>
							<FieldLabel htmlFor='employee-type'>{t('hr:form.employmentType')}</FieldLabel>
							<Select value={employmentType} onValueChange={(value: string | null) => setEmploymentType((value ?? 'permanent') as TEmploymentType)}>
								<SelectTrigger id='employee-type' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{SELECTABLE_EMPLOYMENT_TYPES.map((type) => (
										<SelectItem key={type} value={type}>
											{t(`hr:employmentType.${type}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						{freelance && (
							<FreelanceRateFields idPrefix='employee' rateType={rateType} onRateTypeChange={setRateType} dailyRate={dailyRate} onDailyRateChange={setDailyRate} />
						)}
						<PlacementField id='employee-placement' value={placement} onChange={setPlacement} />
						<Field>
							<FieldLabel htmlFor='employee-work-type'>{t('hr:form.workType')}</FieldLabel>
							<Select value={workType} onValueChange={(value: string | null) => setWorkType((value ?? 'onsite') as TWorkType)}>
								<SelectTrigger id='employee-work-type' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{WORK_TYPES.map((type) => (
										<SelectItem key={type} value={type}>
											{t(`hr:workType.${type}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel htmlFor='employee-hire-date' optional>
								{t('hr:form.hireDate')}
							</FieldLabel>
							<DatePicker id='employee-hire-date' value={hireDate} onChange={setHireDate} />
						</Field>
					</div>
					{askRoles && (
						<Field data-invalid={errors['employee-role-first'] ? true : undefined}>
							<FieldLabel required>{t('hr:form.roles')}</FieldLabel>
							<RoleCheckboxes
								idPrefix='employee-role'
								options={grantableRoles}
								value={roles}
								onChange={setRoles}
								invalid={Boolean(errors['employee-role-first'])}
								describedBy='employee-role-hint'
							/>
							{errors['employee-role-first'] ? (
								<FieldError id='employee-role-hint'>{errors['employee-role-first']}</FieldError>
							) : (
								<FieldDescription id='employee-role-hint'>{t('hr:form.rolesHint')}</FieldDescription>
							)}
						</Field>
					)}
				</FieldGroup>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('hr:form.cancel')}
					</Button>
					<Button type='submit' disabled={save.isPending}>
						{save.isPending ? t('common:action.saving') : t('hr:form.inviteAndCreate')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
