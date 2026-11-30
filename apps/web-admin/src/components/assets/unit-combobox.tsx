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
import {
	BORROWABLE_UNIT_SEARCH_LIMIT,
	borrowableUnitsQueryOptions,
	type TBorrowableUnit,
} from '@/lib/borrowing-api';

/** `code · name · serial · warehouse / storage`, skipping what is unknown. */
export function borrowableUnitLabel(unit: TBorrowableUnit): string {
	const location = [unit.warehouseName, unit.storageName ?? unit.locationDescription]
		.filter(Boolean)
		.join(' / ');
	return [unit.code, unit.name, unit.serialNumber, location]
		.filter(Boolean)
		.join(' · ');
}

/**
 * Searchable picker of units that may be borrowed (M06-1, OD1/X7).
 *
 * @remarks
 * Reads `GET /inventory/borrowings/available-units`, which is guarded by
 * `asset_borrowing:create` rather than `asset:read`, so a technician can pick a
 * unit without seeing the asset register or any asset value. The search runs
 * on the server (code, name or serial). `excludeIds` drops units already on
 * the request. The backend re-checks availability at create and at issue, so
 * the list is a convenience, not a second source of truth.
 */
export function UnitCombobox({
	id,
	value,
	onChange,
	excludeIds = [],
	className = 'w-full',
}: {
	id?: string;
	value: TBorrowableUnit | null;
	onChange: (unit: TBorrowableUnit | null) => void;
	excludeIds?: readonly string[];
	className?: string;
}) {
	const { t } = useTranslation(['assets']);
	const [query, setQuery] = useState('');
	// The input shows the picked label; that text is not a search.
	const search = useDeferredValue(
		value && query === borrowableUnitLabel(value) ? '' : query.trim(),
	);
	const units = useQuery({
		...borrowableUnitsQueryOptions({
			page: 1,
			limit: BORROWABLE_UNIT_SEARCH_LIMIT,
			search: search === '' ? undefined : search,
		}),
		placeholderData: (previous) => previous,
	});

	const items = useMemo(() => {
		const rows = (units.data?.rows ?? []).filter((row) => !excludeIds.includes(row.id));
		return value && !rows.some((row) => row.id === value.id) ? [value, ...rows] : rows;
	}, [units.data, excludeIds, value]);

	return (
		<Combobox
			items={items}
			value={value}
			onValueChange={(next: TBorrowableUnit | null) => onChange(next)}
			isItemEqualToValue={(item: TBorrowableUnit, candidate: TBorrowableUnit) =>
				item.id === candidate.id
			}
			itemToStringLabel={borrowableUnitLabel}
			onInputValueChange={(next: string) => setQuery(next)}
			filter={null}
		>
			<ComboboxInput
				id={id}
				className={className}
				placeholder={t('assets:borrowingForm.searchUnits')}
				aria-label={t('assets:borrowingForm.searchUnits')}
			/>
			<ComboboxContent>
				<ComboboxList>
					<ComboboxEmpty>{t('assets:borrowingForm.noAvailableUnits')}</ComboboxEmpty>
					{items.map((item) => (
						<ComboboxItem key={item.id} value={item}>
							{borrowableUnitLabel(item)}
						</ComboboxItem>
					))}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}
