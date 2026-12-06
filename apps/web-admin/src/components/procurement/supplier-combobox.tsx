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
import { supplierCompaniesQueryOptions } from '@/lib/supplier-api';

/** A supplier as the picker shows it: code and name, never the id. */
export type TSupplierRef = { id: string; code: string; name: string };

const label = (supplier: TSupplierRef) => `${supplier.code} — ${supplier.name}`;

/**
 * One searchable picker of active suppliers (F80, U-7b rule 6), replacing a
 * separate "Find supplier" box plus a select.
 *
 * @remarks
 * Searches on the server (`GET /suppliers/companies?search=`), 20 rows at a
 * time. `initial` names the stored supplier of an existing document, so it
 * shows even when it is inactive or outside the first page.
 */
export function SupplierCombobox({
	id,
	value,
	initial,
	invalid,
	onChange,
}: {
	id: string;
	value: string;
	initial?: TSupplierRef | null;
	invalid?: boolean;
	onChange: (supplierId: string) => void;
}) {
	const { t } = useTranslation(['procurement']);
	const [query, setQuery] = useState('');
	const [picked, setPicked] = useState<TSupplierRef | null>(initial ?? null);
	const selected = picked && picked.id === value ? picked : null;
	const search = useDeferredValue(selected && query === label(selected) ? '' : query);
	const suppliers = useQuery({
		...supplierCompaniesQueryOptions({ status: 'active', search: search.trim() || undefined, limit: 20 }),
		placeholderData: (previous) => previous,
	});
	const items = useMemo(() => {
		const rows: TSupplierRef[] = (suppliers.data?.data ?? []).map(({ id: rowId, code, name }) => ({ id: rowId, code, name }));
		return selected && !rows.some((row) => row.id === selected.id) ? [selected, ...rows] : rows;
	}, [suppliers.data, selected]);

	return (
		<Combobox
			items={items}
			value={selected}
			onValueChange={(next: TSupplierRef | null) => {
				setPicked(next);
				onChange(next?.id ?? '');
			}}
			isItemEqualToValue={(item: TSupplierRef, candidate: TSupplierRef) => item.id === candidate.id}
			itemToStringLabel={label}
			onInputValueChange={(next: string) => setQuery(next)}
			filter={null}
		>
			<ComboboxInput id={id} className='w-full' placeholder={t('procurement:po.supplierSearchHint')} aria-invalid={invalid || undefined} />
			<ComboboxContent>
				<ComboboxList>
					<ComboboxEmpty>{t('procurement:po.supplierEmpty')}</ComboboxEmpty>
					{items.map((item) => (
						<ComboboxItem key={item.id} value={item}>
							{label(item)}
						</ComboboxItem>
					))}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}
