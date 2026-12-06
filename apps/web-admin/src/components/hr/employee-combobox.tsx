import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
	Combobox,
	ComboboxChip,
	ComboboxChips,
	ComboboxChipsInput,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
	ComboboxValue,
	useComboboxAnchor,
} from '@ims-erp/ui/components/combobox';
import { activeEmployeesQueryOptions, type TPersonRef } from '@/lib/hr-records-api';

/**
 * Whether an employee matches what was typed: name or employee code,
 * case-insensitive, every word anywhere ("fah 97" finds "Fahri · DEMO-M097-FAHRI").
 */
export function matchesEmployee(employee: TPersonRef, query: string): boolean {
	const haystack = `${employee.fullName} ${employee.employeeCode}`.toLowerCase();
	return query
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.every((word) => haystack.includes(word));
}

/**
 * Searchable employee picker (U-18, ERP-0277): the user types a name or code
 * instead of scrolling a dropdown of every employee.
 *
 * @remarks
 * Drop-in for the old select: the value is the employee id, `''` when empty.
 * With `allowAll` it serves as a list filter: the empty value means "every
 * employee", shown as the placeholder, and a clear button returns to it.
 * Reads every active employee from `/human-resources/active-employees`
 * (`employee:read`, no page cap) and filters in the browser.
 */
export function EmployeeCombobox({
	id,
	value,
	onChange,
	required,
	allowAll,
	className,
	exclude,
	invalid,
}: {
	id?: string;
	value: string;
	onChange: (value: string) => void;
	required?: boolean;
	/** Filter mode: label of the empty "all employees" choice. */
	allowAll?: string;
	className?: string;
	/** U-23: employees not offered (e.g. who already have a salary row this month). */
	exclude?: readonly string[];
	/** Marks the box as wrong (P7-6 field error). */
	invalid?: boolean;
}) {
	const { t } = useTranslation('hr');
	const { data } = useQuery(activeEmployeesQueryOptions());
	const employees = useMemo(() => (data ?? []).filter((employee) => !exclude?.includes(employee.id) || employee.id === value), [data, exclude, value]);
	const selected = useMemo(() => employees.find((employee) => employee.id === value) ?? null, [employees, value]);
	const [query, setQuery] = useState('');

	// The input shows the picked name; that text is not a search.
	const search = selected && query === selected.fullName ? '' : query.trim();
	const items = useMemo(
		() => (search === '' ? employees : employees.filter((employee) => matchesEmployee(employee, search))),
		[employees, search],
	);

	// A saved id that is no longer an active employee (e.g. an old claim) keeps
	// its value; the box says so instead of looking empty.
	const notActive = value !== '' && data !== undefined && selected === null;
	const placeholder = notActive ? t('pick.employeeNotActive') : (allowAll ?? t('pick.employeeSearch'));

	return (
		<Combobox
			items={items}
			value={selected}
			onValueChange={(next: TPersonRef | null) => onChange(next?.id ?? '')}
			isItemEqualToValue={(item: TPersonRef, candidate: TPersonRef) => item.id === candidate.id}
			itemToStringLabel={(employee: TPersonRef) => employee.fullName}
			onInputValueChange={(next: string) => setQuery(next)}
			filter={null}
		>
			<ComboboxInput
				id={id}
				className={className ?? 'w-full'}
				placeholder={placeholder}
				aria-label={t('field.employee')}
				aria-required={required || undefined}
				aria-invalid={invalid || undefined}
				showClear={selected !== null}
			/>
			<ComboboxContent>
				<ComboboxList>
					<ComboboxEmpty>{t('pick.employeeEmpty')}</ComboboxEmpty>
					{items.map((employee) => (
						<ComboboxItem key={employee.id} value={employee}>
							<span>{employee.fullName}</span>
							<span className='ml-2 font-mono text-xs text-muted-foreground'>{employee.employeeCode}</span>
						</ComboboxItem>
					))}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}

/**
 * Searchable multi-employee picker (U-16): chips for the chosen employees and
 * a search box matching name or code like {@link EmployeeCombobox}.
 *
 * @remarks
 * The value is a list of employee ids; an empty list shows `placeholder`
 * (the caller decides what "none chosen" means, e.g. "every active
 * employee" in the schedule fill). Reads the same active-employee list.
 */
export function EmployeeMultiCombobox({
	id,
	value,
	onChange,
	placeholder,
}: {
	id?: string;
	value: readonly string[];
	onChange: (value: string[]) => void;
	placeholder: string;
}) {
	const { t } = useTranslation('hr');
	const anchor = useComboboxAnchor();
	const { data } = useQuery(activeEmployeesQueryOptions());
	const employees = useMemo(() => data ?? [], [data]);
	const selected = useMemo(() => employees.filter((employee) => value.includes(employee.id)), [employees, value]);

	return (
		<Combobox<TPersonRef, true>
			multiple
			items={employees}
			value={selected}
			onValueChange={(next: TPersonRef[]) => onChange(next.map((employee) => employee.id))}
			isItemEqualToValue={(item: TPersonRef, candidate: TPersonRef) => item.id === candidate.id}
			itemToStringLabel={(employee: TPersonRef) => employee.fullName}
			filter={(employee: TPersonRef, query: string) => matchesEmployee(employee, query)}
		>
			<ComboboxChips ref={anchor} className='w-full'>
				<ComboboxValue>
					{(chosen: TPersonRef[]) => (
						<>
							{chosen.map((employee) => (
								<ComboboxChip key={employee.id}>{employee.fullName}</ComboboxChip>
							))}
							<ComboboxChipsInput id={id} aria-label={t('field.employee')} placeholder={chosen.length === 0 ? placeholder : undefined} />
						</>
					)}
				</ComboboxValue>
			</ComboboxChips>
			<ComboboxContent anchor={anchor}>
				<ComboboxEmpty>{t('pick.employeeEmpty')}</ComboboxEmpty>
				<ComboboxList>
					{(employee: TPersonRef) => (
						<ComboboxItem key={employee.id} value={employee}>
							<span>{employee.fullName}</span>
							<span className='ml-2 font-mono text-xs text-muted-foreground'>{employee.employeeCode}</span>
						</ComboboxItem>
					)}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}
