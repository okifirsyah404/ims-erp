import { FreelanceRateFields, PlacementField } from '@/components/hr/placement-fields';
import { minorToRupiah, rupiahToMinor } from '@/lib/format';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { BASE_MEMBER_ROLE, erpRoleLabel, parseRoleList } from '@ims-erp/common';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { PersonalDataFields, personalDataBody, personalDataOf, businessDateOfInstant, type TPersonalData } from '@/components/account/personal-data-fields';
import { RoleCheckboxes } from '@/components/admin/role-checkboxes';
import { toast } from '@/components/toast';
import { CountryPhoneField } from '@/components/form/country-phone-field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import {
	EMPLOYMENT_STATUSES,
	employmentTypeOptions,
	type TFreelanceRateType,
	type TPlacement,
	type TEmployee,
	type TEmploymentStatus,
	type TEmploymentType,
	type TWorkType,
	updateEmployee,
	WORK_TYPES,
	PTKP_STATUSES,
	type TPtkpStatus,
} from '@/lib/hr-api';
import { focusControl } from '@/lib/form-validation';
import { organizationMemberByUserQueryOptions, updateMemberRole } from '@/lib/organization-api';
import { useAssignableOrgRoles } from '@/lib/use-caller-org-roles';
import { usePermission } from '@/lib/use-permission';

/** Select value for "no PTKP status" (Base UI selects need a non-empty value). */
const NO_PTKP = 'none';

/** Whether two role lists hold the same roles, in any order. */
export function sameRoles(a: readonly string[], b: readonly string[]): boolean {
	return [...a].sort().join(',') === [...b].sort().join(',');
}

/**
 * Edits an employee (`PATCH /human-resources/employees/:id`).
 *
 * @remarks
 * U-14 layout: Identity next to Personal data, Employment next to Tax & BPJS,
 * the organization roles below, the buttons at the bottom right.
 *
 * - **Personal data** (gender, birth place and date, marital status) lives on
 *   the login (ERP-0034, decision RU-6): editable once the employee has one,
 *   sent with the same PATCH, which writes it to the login.
 * - **Roles** are a membership fact, saved through the organization member
 *   endpoint after the employee PATCH and only when they changed. They are
 *   checkboxes like the role dialog of `/admin/users`; a role the caller may
 *   not grant stays held and is sent back unchanged. Only a caller holding
 *   `member.update` sees the checkboxes; the backend re-checks every
 *   assignment. A pending invite has no membership yet: the roles land on
 *   claim.
 * - The login email belongs to the invitation and is not edited here.
 */
export function EmployeeEditForm({ employee }: { employee: TEmployee }) {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();

	const [employeeCode, setEmployeeCode] = useState(employee.employeeCode);
	const [fullName, setFullName] = useState(employee.fullName);
	const [nickname, setNickname] = useState(employee.nickname ?? '');
	const [phone, setPhone] = useState(employee.phone ?? '');
	const [nationalId, setNationalId] = useState(employee.nationalId ?? '');
	const [taxId, setTaxId] = useState(employee.taxId ?? '');
	const [ptkpStatus, setPtkpStatus] = useState<string>(employee.ptkpStatus ?? NO_PTKP);
	const [bpjsHealthNumber, setBpjsHealthNumber] = useState(employee.bpjsHealthNumber ?? '');
	const [bpjsEmploymentNumber, setBpjsEmploymentNumber] = useState(employee.bpjsEmploymentNumber ?? '');
	const [employmentStatus, setEmploymentStatus] = useState<TEmploymentStatus>(employee.employmentStatus);
	const [employmentType, setEmploymentType] = useState<TEmploymentType>(employee.employmentType);
	const [workType, setWorkType] = useState<TWorkType>(employee.workType);
	const [placement, setPlacement] = useState<TPlacement>(employee.placement ?? 'office');
	const [rateType, setRateType] = useState<TFreelanceRateType>(employee.freelanceRateType ?? 'daily');
	const [dailyRate, setDailyRate] = useState(employee.freelanceDailyRate !== null && employee.freelanceDailyRate !== undefined ? minorToRupiah(employee.freelanceDailyRate) : '');
	const freelance = employmentType === 'freelance';
	const [hireDate, setHireDate] = useState(businessDateOfInstant(employee.hireDate));
	const [terminationDate, setTerminationDate] = useState(businessDateOfInstant(employee.terminationDate));
	const hasLogin = Boolean(employee.userId);
	const [personal, setPersonal] = useState<TPersonalData>(personalDataOf(employee));
	const [nameError, setNameError] = useState<string | null>(null);
	const [rolesError, setRolesError] = useState<string | null>(null);
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const back = () => void navigate({ to: '/hr/employees/$employeeId', params: { employeeId: employee.id } });

	const organizationId = employee.organizationId;
	const canUpdateRoles = usePermission('member.update');
	// Looked up by user id (`?userId=`), so no page cap can hide the member.
	const memberQuery = useQuery({
		...organizationMemberByUserQueryOptions(organizationId ?? '', employee.userId ?? ''),
		enabled: Boolean(organizationId && employee.userId),
	});
	const member = memberQuery.data ?? undefined;
	// The base `member` role is never picked; the backend adds it back (P7-4).
	const currentRoles = parseRoleList(member?.role ?? '').filter((roleName) => roleName !== BASE_MEMBER_ROLE);
	const { roles: assignableRoles } = useAssignableOrgRoles(organizationId, currentRoles);
	// `null` until the user ticks something: the member query may still be loading.
	const [rolesDraft, setRolesDraft] = useState<string[] | null>(null);
	const roles = rolesDraft ?? currentRoles;
	const lockedRoles = currentRoles.filter((role) => !assignableRoles.includes(role as never));
	const editRoles = Boolean(member && organizationId && canUpdateRoles);
	const rolesChanged = editRoles && rolesDraft !== null && !sameRoles(rolesDraft, currentRoles);

	const save = useMutation({
		mutationFn: async () => {
			await updateEmployee(employee.id, {
				employeeCode: employeeCode.trim() || null,
				fullName: fullName.trim(),
				nickname: nickname.trim() || null,
				phone: phone || null,
				nationalId: nationalId.trim() || null,
				taxId: taxId.trim() || null,
				ptkpStatus: ptkpStatus === NO_PTKP ? null : (ptkpStatus as TPtkpStatus),
				bpjsHealthNumber: bpjsHealthNumber.trim() || null,
				bpjsEmploymentNumber: bpjsEmploymentNumber.trim() || null,
				employmentStatus,
				employmentType,
				workType,
				placement,
				freelanceRateType: freelance ? rateType : null,
				freelanceDailyRate: freelance && rateType === 'daily' && dailyRate ? rupiahToMinor(dailyRate) : null,
				hireDate: hireDate || null,
				terminationDate: terminationDate || null,
				// Written to the login; without one the backend would ignore it.
				...(hasLogin ? personalDataBody(personal) : {}),
			});
			if (rolesChanged && organizationId && member) {
				await updateMemberRole(organizationId, member.id, roles);
				return { rolesSaved: true };
			}
			return { rolesSaved: false };
		},
		onSuccess: async ({ rolesSaved }) => {
			toast.success(rolesSaved ? t('hr:form.savedWithRoles') : t('hr:form.saved'));
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: ['hr', 'employees'] }),
				// The edited member may be the caller: every nav gate reads the
				// permission cache, so it is refreshed with the member lists.
				...(rolesSaved
					? [
							queryClient.invalidateQueries({ queryKey: ['organizations', organizationId, 'members'] }),
							queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
							queryClient.invalidateQueries({ queryKey: ['erp-has-permission'] }),
						]
					: []),
			]);
			back();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	const text = (id: string, label: string, value: string, set: (value: string) => void, options: { inputMode?: 'numeric' } = {}) => (
		<Field>
			<FieldLabel htmlFor={id} optional>
				{label}
			</FieldLabel>
			<Input id={id} inputMode={options.inputMode} value={value} onChange={(event) => set(event.target.value)} />
		</Field>
	);

	const select = <T extends string>(id: string, label: string, value: T, values: readonly T[], labelOf: (value: T) => string, set: (value: T) => void) => (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Select value={value} onValueChange={(next: string | null) => next && set(next as T)}>
				<SelectTrigger id={id} className='w-full'>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{values.map((option) => (
						<SelectItem key={option} value={option}>
							{labelOf(option)}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</Field>
	);

	return (
		<form
			noValidate
			className='flex flex-col gap-4 p-6'
			onSubmit={(event) => {
				event.preventDefault();
				setFormMessage(null);
				const name = fullName.trim() ? null : t('common:formError.required', { label: t('hr:form.fullName') });
				const rolesIssue = rolesChanged && roles.length === 0 ? t('hr:form.rolesRequired') : null;
				setNameError(name);
				setRolesError(rolesIssue);
				if (name) return focusControl('fullName');
				if (rolesIssue) return focusControl('employee-edit-role-first');
				save.mutate();
			}}
		>
			<div className='flex flex-wrap items-end justify-between gap-2'>
				<div>
					<h1 className='text-xl font-semibold'>{t('hr:form.editEmployee')}</h1>
					<p className='font-mono text-sm text-muted-foreground'>{employee.employeeCode}</p>
				</div>
				<RequiredLegend />
			</div>
			<FormErrorSummary items={[]} formMessage={formMessage} />

			<div className='grid items-start gap-4 lg:grid-cols-2'>
				<Card>
					<CardHeader>
						<CardTitle>{t('hr:form.identity')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-4 sm:grid-cols-2'>
						<Field data-invalid={nameError ? true : undefined} className='sm:col-span-2'>
							<FieldLabel htmlFor='fullName' required>
								{t('hr:form.fullName')}
							</FieldLabel>
							<Input id='fullName' maxLength={200} aria-invalid={Boolean(nameError)} value={fullName} onChange={(event) => setFullName(event.target.value)} />
							{nameError && <FieldError>{nameError}</FieldError>}
						</Field>
						{text('employeeCode', t('hr:form.employeeCode'), employeeCode, setEmployeeCode)}
						{text('nickname', t('hr:form.nickname'), nickname, setNickname)}
						{text('nationalId', t('hr:form.nationalId'), nationalId, setNationalId, { inputMode: 'numeric' })}
						<Field>
							<FieldLabel htmlFor='phone' optional>
								{t('hr:form.phone')}
							</FieldLabel>
							<CountryPhoneField id='phone' defaultValue={employee.phone} required={false} onChange={setPhone} />
						</Field>
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>{t('hr:account.personal')}</CardTitle>
						<CardDescription>{hasLogin ? t('hr:form.personalHint') : t('hr:form.personalNoLogin')}</CardDescription>
					</CardHeader>
					<CardContent>
						<PersonalDataFields idPrefix='employee-personal' value={personal} onChange={setPersonal} disabled={!hasLogin} />
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>{t('hr:form.employment')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-4 sm:grid-cols-2'>
						{select('employmentStatus', t('hr:form.employmentStatus'), employmentStatus, EMPLOYMENT_STATUSES, (value) => t(`hr:status.${value}`), setEmploymentStatus)}
						{select('employmentType', t('hr:form.employmentType'), employmentType, employmentTypeOptions(employee.employmentType), (value) => t(`hr:employmentType.${value}`), setEmploymentType)}
						{freelance && (
							<FreelanceRateFields idPrefix='employee-edit' rateType={rateType} onRateTypeChange={setRateType} dailyRate={dailyRate} onDailyRateChange={setDailyRate} />
						)}
						<PlacementField id='placement' value={placement} onChange={setPlacement} />
						{select('workType', t('hr:form.workType'), workType, WORK_TYPES, (value) => t(`hr:workType.${value}`), setWorkType)}
						<Field>
							<FieldLabel htmlFor='hireDate' optional>
								{t('hr:form.hireDate')}
							</FieldLabel>
							<DatePicker id='hireDate' value={hireDate} onChange={setHireDate} />
						</Field>
						<Field>
							<FieldLabel htmlFor='terminationDate' optional>
								{t('hr:form.terminationDate')}
							</FieldLabel>
							<DatePicker id='terminationDate' value={terminationDate} onChange={setTerminationDate} />
						</Field>
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>{t('hr:form.taxBpjs')}</CardTitle>
						<CardDescription>{t('hr:form.taxBpjsHint')}</CardDescription>
					</CardHeader>
					<CardContent className='grid gap-4 sm:grid-cols-2'>
						{text('taxId', t('hr:form.taxId'), taxId, setTaxId, { inputMode: 'numeric' })}
						<Field>
							<FieldLabel htmlFor='ptkpStatus' optional>
								{t('hr:form.ptkpStatus')}
							</FieldLabel>
							<Select value={ptkpStatus} onValueChange={(value: string | null) => setPtkpStatus(value ?? NO_PTKP)}>
								<SelectTrigger id='ptkpStatus' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={NO_PTKP}>{t('hr:form.ptkpNone')}</SelectItem>
									{PTKP_STATUSES.map((value) => (
										<SelectItem key={value} value={value}>
											{value}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						{text('bpjsHealthNumber', t('hr:form.bpjsHealthNumber'), bpjsHealthNumber, setBpjsHealthNumber, { inputMode: 'numeric' })}
						{text('bpjsEmploymentNumber', t('hr:form.bpjsEmploymentNumber'), bpjsEmploymentNumber, setBpjsEmploymentNumber, { inputMode: 'numeric' })}
					</CardContent>
				</Card>
			</div>

			<Card>
				<CardHeader>
					<CardTitle>{t('hr:form.roles')}</CardTitle>
					<CardDescription>{editRoles ? t('hr:form.roleManageHint') : member ? t('hr:form.roleReadOnly') : t('hr:form.roleNoMember')}</CardDescription>
				</CardHeader>
				{member && (
					<CardContent>
						{editRoles ? (
							<Field data-invalid={rolesError ? true : undefined}>
								<RoleCheckboxes
									idPrefix='employee-edit-role'
									options={assignableRoles}
									value={roles}
									onChange={setRolesDraft}
									invalid={Boolean(rolesError)}
									describedBy={rolesError ? 'employee-edit-role-error' : undefined}
								/>
								{rolesError && <FieldError id='employee-edit-role-error'>{rolesError}</FieldError>}
								{lockedRoles.length > 0 && (
									<FieldDescription>{t('hr:form.rolesLocked', { roles: lockedRoles.map((role) => erpRoleLabel(role, i18n.language)).join(', ') })}</FieldDescription>
								)}
							</Field>
						) : (
							<div className='flex flex-wrap gap-1.5'>
								{(currentRoles.length > 0 ? currentRoles : [BASE_MEMBER_ROLE]).map((roleName) => (
									<Badge key={roleName} variant='secondary'>
										{erpRoleLabel(roleName, i18n.language)}
									</Badge>
								))}
							</div>
						)}
					</CardContent>
				)}
			</Card>

			<div className='flex justify-end gap-2'>
				<Button type='button' variant='outline' onClick={back}>
					{t('hr:form.cancel')}
				</Button>
				<Button type='submit' disabled={save.isPending}>
					{save.isPending ? t('common:action.saving') : t('hr:form.save')}
				</Button>
			</div>
		</form>
	);
}
