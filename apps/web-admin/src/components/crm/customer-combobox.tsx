import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
	Combobox,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
} from '@ims-erp/ui/components/combobox';
import { customerQueryOptions, customersQueryOptions, type TCustomerRef } from '@/lib/customer-api';

/**
 * Searchable picker of active customer persons (U-7a, rule 6): one box the
 * user types a name or code into, instead of a separate search box and a
 * select.
 *
 * @remarks
 * The value is the customer id (`''` when empty). Searches on the server
 * (`search`, 20 rows); the chosen customer stays shown even when it is not in
 * the latest result, read once by id.
 */
export function CustomerCombobox({
	id,
	value,
	onChange,
	placeholder,
	required,
	invalid,
	disabled = false,
	className = 'w-full',
}: {
	id?: string;
	value: string;
	onChange: (customerId: string) => void;
	placeholder: string;
	required?: boolean;
	invalid?: boolean;
	disabled?: boolean;
	className?: string;
}) {
	const { t } = useTranslation('crm');
	const [query, setQuery] = useState('');
	const search = useDeferredValue(query.trim());
	const picked = useQuery({ ...customerQueryOptions(value), enabled: value !== '' });
	const selected = useMemo<TCustomerRef | null>(
		() => (picked.data ? { id: picked.data.id, code: picked.data.code, name: picked.data.name } : null),
		[picked.data],
	);
	const label = (item: TCustomerRef) => `${item.code} - ${item.name}`;
	// The input shows the picked customer; that text is not a search.
	const term = selected && search === label(selected) ? '' : search;
	const customers = useQuery(customersQueryOptions({ page: 1, limit: 20, status: 'active', search: term || undefined }));
	const items = useMemo(() => {
		const rows: TCustomerRef[] = (customers.data?.data ?? []).map(({ id: rowId, code, name }) => ({ id: rowId, code, name }));
		return selected && !rows.some((row) => row.id === selected.id) ? [selected, ...rows] : rows;
	}, [customers.data, selected]);

	return (
		<Combobox
			items={items}
			value={selected}
			onValueChange={(next: TCustomerRef | null) => onChange(next?.id ?? '')}
			isItemEqualToValue={(item: TCustomerRef, candidate: TCustomerRef) => item.id === candidate.id}
			itemToStringLabel={label}
			onInputValueChange={(next: string) => setQuery(next)}
			filter={null}
			disabled={disabled}
		>
			<ComboboxInput
				id={id}
				className={className}
				placeholder={placeholder}
				aria-required={required || undefined}
				aria-invalid={invalid || undefined}
				disabled={disabled}
				showClear={selected !== null && !disabled}
			/>
			<ComboboxContent>
				<ComboboxList>
					<ComboboxEmpty>{t('customers.noResults')}</ComboboxEmpty>
					{items.map((item) => (
						<ComboboxItem key={item.id} value={item}>
							<span>{item.name}</span>
							<span className='ml-2 font-mono text-xs text-muted-foreground'>{item.code}</span>
						</ComboboxItem>
					))}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}
