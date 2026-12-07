import { useTranslation } from 'react-i18next';

import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { FieldLabel } from '@/components/form/field-label';
import { GENDERS, MARITAL_STATUSES, type TGender, type TMaritalStatus } from '@/lib/hr-api';

/** Personal data kept on the login (ERP-0034, decision RU-6), as a form edits it. */
export type TPersonalData = {
	gender: TGender | null;
	birthPlace: string;
	/** Jakarta business date `YYYY-MM-DD`, `''` when empty. */
	birthDate: string;
	maritalStatus: TMaritalStatus | null;
};

/** Select value for "not filled" (Base UI selects need a non-empty value). */
const NONE = 'none';

/**
 * The API returns the birth date as the instant of Jakarta midnight; a form
 * edits it as the `YYYY-MM-DD` business date.
 */
export function businessDateOfInstant(value: string | null | undefined): string {
	if (!value) return '';
	return new Date(Date.parse(value) + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** The form state of personal data read from an employee or a profile. */
export function personalDataOf(source: { gender?: string | null; birthPlace?: string | null; birthDate?: string | null; maritalStatus?: string | null }): TPersonalData {
	return {
		gender: GENDERS.includes(source.gender as TGender) ? (source.gender as TGender) : null,
		birthPlace: source.birthPlace ?? '',
		birthDate: businessDateOfInstant(source.birthDate),
		maritalStatus: MARITAL_STATUSES.includes(source.maritalStatus as TMaritalStatus) ? (source.maritalStatus as TMaritalStatus) : null,
	};
}

/** The API body of personal data: empty fields are sent as `null` (cleared). */
export function personalDataBody(value: TPersonalData) {
	return {
		gender: value.gender,
		birthPlace: value.birthPlace.trim() || null,
		birthDate: value.birthDate || null,
		maritalStatus: value.maritalStatus,
	};
}

/**
 * Gender, place and date of birth, marital status (U-14).
 *
 * @remarks
 * One set of fields for the two places that edit them: HR in the employee
 * edit form, and the person on `/accounts`. All optional.
 */
export function PersonalDataFields({
	idPrefix,
	value,
	onChange,
	disabled,
}: {
	idPrefix: string;
	value: TPersonalData;
	onChange: (value: TPersonalData) => void;
	disabled?: boolean;
}) {
	const { t } = useTranslation('hr');
	const set = (patch: Partial<TPersonalData>) => onChange({ ...value, ...patch });
	return (
		<div className='grid gap-4 sm:grid-cols-2'>
			<Field>
				<FieldLabel htmlFor={`${idPrefix}-gender`} optional>
					{t('account.gender')}
				</FieldLabel>
				<Select disabled={disabled} value={value.gender ?? NONE} onValueChange={(next: string | null) => set({ gender: next && next !== NONE ? (next as TGender) : null })}>
					<SelectTrigger id={`${idPrefix}-gender`} className='w-full'>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={NONE}>{t('account.notFilled')}</SelectItem>
						{GENDERS.map((gender) => (
							<SelectItem key={gender} value={gender}>
								{t(`account.genderOption.${gender}`)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${idPrefix}-marital`} optional>
					{t('account.maritalStatus')}
				</FieldLabel>
				<Select
					disabled={disabled}
					value={value.maritalStatus ?? NONE}
					onValueChange={(next: string | null) => set({ maritalStatus: next && next !== NONE ? (next as TMaritalStatus) : null })}
				>
					<SelectTrigger id={`${idPrefix}-marital`} className='w-full'>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={NONE}>{t('account.notFilled')}</SelectItem>
						{MARITAL_STATUSES.map((status) => (
							<SelectItem key={status} value={status}>
								{t(`account.maritalOption.${status}`)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${idPrefix}-birth-place`} optional>
					{t('account.birthPlace')}
				</FieldLabel>
				<Input id={`${idPrefix}-birth-place`} disabled={disabled} maxLength={200} value={value.birthPlace} onChange={(event) => set({ birthPlace: event.target.value })} />
			</Field>
			<Field>
				<FieldLabel htmlFor={`${idPrefix}-birth-date`} optional>
					{t('account.birthDate')}
				</FieldLabel>
				<DatePicker id={`${idPrefix}-birth-date`} disabled={disabled} value={value.birthDate} onChange={(next) => set({ birthDate: next })} />
			</Field>
		</div>
	);
}
