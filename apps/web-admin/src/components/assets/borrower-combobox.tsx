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
import { borrowerOptionsQueryOptions, type TBorrowerOption } from '@/lib/borrowing-api';

/**
 * Borrower picker (ERP-0250, OD4): an active employee with a login, or an
 * active customer, chosen by name instead of a typed id.
 *
 * @remarks
 * Served by `/inventory/borrowing-requests/borrower-options`, guarded like the
 * unit picker (`asset_borrowing:create`), so a technician needs neither
 * `customer:read` nor the member list. Searches on the server; the backend
 * still checks the borrower when the request is created.
 */
export function BorrowerCombobox({
	id,
	type,
	value,
	onChange,
}: {
	id?: string;
	type: 'user' | 'customer';
	value: TBorrowerOption | null;
	onChange: (option: TBorrowerOption | null) => void;
}) {
	const { t } = useTranslation(['assets', 'hr']);
	const [query, setQuery] = useState('');
	// The input shows the picked name; that text is not a search.
	const search = useDeferredValue(value && query === value.name ? '' : query.trim());
	const options = useQuery({
		...borrowerOptionsQueryOptions(type, search === '' ? undefined : search),
		placeholderData: (previous) => previous,
	});

	const items = useMemo(() => {
		const rows = options.data ?? [];
		return value && !rows.some((row) => row.id === value.id) ? [value, ...rows] : rows;
	}, [options.data, value]);

	/** Second line: the customer code, or the employee's placement in words. */
	const detailOf = (option: TBorrowerOption): string | null => {
		if (type === 'customer') return option.detail;
		if (option.detail === 'office') return t('hr:placement.office');
		if (option.detail === 'field') return t('hr:placement.field');
		return null;
	};

	const placeholder =
		type === 'user' ? t('assets:borrowingForm.searchUser') : t('assets:borrowingForm.searchCustomer');

	return (
		<Combobox
			items={items}
			value={value}
			onValueChange={(next: TBorrowerOption | null) => onChange(next)}
			isItemEqualToValue={(item: TBorrowerOption, candidate: TBorrowerOption) => item.id === candidate.id}
			itemToStringLabel={(option: TBorrowerOption) => option.name}
			onInputValueChange={(next: string) => setQuery(next)}
			filter={null}
		>
			<ComboboxInput id={id} className='w-full' placeholder={placeholder} aria-label={placeholder} />
			<ComboboxContent>
				<ComboboxList>
					<ComboboxEmpty>
						{type === 'user' ? t('assets:borrowingForm.noUsers') : t('assets:borrowingForm.noCustomers')}
					</ComboboxEmpty>
					{items.map((item) => {
						const detail = detailOf(item);
						return (
							<ComboboxItem key={item.id} value={item}>
								<span>{item.name}</span>
								{detail ? <span className='ml-2 text-xs text-muted-foreground'>{detail}</span> : null}
							</ComboboxItem>
						);
					})}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}
