import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
	Combobox,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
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
}: {
	id?: string;
	value: string;
	onChange: (value: string) => void;
	required?: boolean;
	/** Filter mode: label of the empty "all employees" choice. */
	allowAll?: string;
	className?: string;
}) {
	const { t } = useTranslation('hr');
	const { data } = useQuery(activeEmployeesQueryOptions());
	const employees = useMemo(() => data ?? [], [data]);
	const selected = useMemo(() => employees.find((employee) => employee.id === value) ?? null, [employees, value]);
	const [query, setQuery] = useState('');

	// The input shows the picked name; that text is not a search.
	const search = selected && query === selected.fullName ? '' : query.trim();
	const items = useMemo(
		() => (search === '' ? employees : employees.filter((employee) => matchesEmployee(employee, search))),
		[employees, search],
	);

	const placeholder = allowAll ?? t('pick.employeeSearch');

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
