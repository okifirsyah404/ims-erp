import { useTranslation } from 'react-i18next';

import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Field, FieldError } from '@ims-erp/ui/components/field';
import { FieldLabel } from '@/components/form/field-label';

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/** The years the backend accepts for a tax period (2000–2100), newest first, up to next year. */
function yearOptions(current: string): string[] {
	const last = Math.min(2100, new Date().getFullYear() + 1);
	const years = Array.from({ length: last - 2000 + 1 }, (_, index) => String(last - index));
	// A stored year outside the range (an old row) stays selectable.
	if (current !== '' && !years.includes(current)) years.unshift(current);
	return years;
}

/**
 * Month of a tax period as a month-name select (U-7f, rule 9): the value is
 * `"1"`–`"12"`, the label the month name in the UI language.
 */
export function MonthSelect({
	id,
	value,
	onChange,
	placeholder,
	invalid,
	className = 'w-full',
	ariaLabel,
}: {
	id: string;
	value: string;
	onChange: (month: string) => void;
	placeholder: string;
	invalid?: boolean;
	className?: string;
	/** Only when no visible label points at `id`. */
	ariaLabel?: string;
}) {
	const { i18n } = useTranslation();
	const monthName = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'id-ID', {
		month: 'long',
		timeZone: 'UTC',
	});
	const label = (month: number) => monthName.format(Date.UTC(2000, month - 1, 1));
	return (
		<Select value={value} onValueChange={(next: string | null) => onChange(next ?? '')}>
			<SelectTrigger id={id} aria-label={ariaLabel} aria-invalid={invalid || undefined} className={className}>
				<SelectValue placeholder={placeholder}>{value === '' ? null : label(Number(value))}</SelectValue>
			</SelectTrigger>
			<SelectContent>
				{MONTHS.map((month) => (
					<SelectItem key={month} value={String(month)}>
						{label(month)}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

/** Year of a tax period as a select over the years the backend accepts (U-7f, rule 9). */
export function YearSelect({
	id,
	value,
	onChange,
	placeholder,
	invalid,
	className = 'w-full',
	ariaLabel,
}: {
	id: string;
	value: string;
	onChange: (year: string) => void;
	placeholder: string;
	invalid?: boolean;
	className?: string;
	/** Only when no visible label points at `id`. */
	ariaLabel?: string;
}) {
	return (
		<Select value={value} onValueChange={(next: string | null) => onChange(next ?? '')}>
			<SelectTrigger id={id} aria-label={ariaLabel} aria-invalid={invalid || undefined} className={className}>
				<SelectValue placeholder={placeholder}>{value === '' ? null : value}</SelectValue>
			</SelectTrigger>
			<SelectContent>
				{yearOptions(value).map((year) => (
					<SelectItem key={year} value={year}>
						{year}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

/**
 * Month and year of a bupot period (M10-3), each with its visible label
 * (U-7f). The caller fills them from the transaction date and stops following
 * the date once the user edits them.
 */
export function WithholdingPeriodFields({
	value,
	onChange,
	idPrefix,
	errors = {},
}: {
	value: { year: string; month: string };
	onChange: (value: { year: string; month: string }) => void;
	idPrefix: string;
	/** Worded errors under the month and the year. */
	errors?: { month?: string; year?: string };
}) {
	const { t } = useTranslation(['tax']);
	return (
		<div className='grid gap-3 sm:grid-cols-2'>
			<Field data-invalid={errors.month ? true : undefined}>
				<FieldLabel htmlFor={`${idPrefix}-month`} required>
					{t('tax:withholding.periodMonth')}
				</FieldLabel>
				<MonthSelect
					id={`${idPrefix}-month`}
					value={value.month}
					placeholder={t('tax:withholding.periodMonth')}
					invalid={Boolean(errors.month)}
					onChange={(month) => onChange({ ...value, month })}
				/>
				{errors.month ? <FieldError>{errors.month}</FieldError> : null}
			</Field>
			<Field data-invalid={errors.year ? true : undefined}>
				<FieldLabel htmlFor={`${idPrefix}-year`} required>
					{t('tax:withholding.periodYear')}
				</FieldLabel>
				<YearSelect
					id={`${idPrefix}-year`}
					value={value.year}
					placeholder={t('tax:withholding.periodYear')}
					invalid={Boolean(errors.year)}
					onChange={(year) => onChange({ ...value, year })}
				/>
				{errors.year ? <FieldError>{errors.year}</FieldError> : null}
			</Field>
		</div>
	);
}
