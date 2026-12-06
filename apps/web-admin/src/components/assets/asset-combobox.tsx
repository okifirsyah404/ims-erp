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
import { assetsQueryOptions } from '@/lib/asset-api';

/** What the asset picker keeps of a picked asset. */
export type TAssetPick = { id: string; code: string; name: string };

/**
 * Searchable picker of registered assets (U-7e, F71/F72): one box the user
 * types a code or name into, instead of a raw "Asset id" field.
 *
 * @remarks
 * Searches `GET /inventory/items` on the server (20 rows, `asset:read`). The
 * value is the picked asset itself, so its label stays shown when it is not
 * in the latest result.
 */
export function AssetCombobox({
	id,
	value,
	onChange,
	placeholder,
	invalid,
	excludeIds = [],
	className = 'w-full',
}: {
	id?: string;
	value: TAssetPick | null;
	onChange: (asset: TAssetPick | null) => void;
	placeholder: string;
	invalid?: boolean;
	excludeIds?: readonly string[];
	className?: string;
}) {
	const { t } = useTranslation('common');
	const [query, setQuery] = useState('');
	const label = (asset: TAssetPick) => `${asset.code} - ${asset.name}`;
	// The input shows the picked asset; that text is not a search.
	const search = useDeferredValue(value && query === label(value) ? '' : query.trim());
	const assets = useQuery({
		...assetsQueryOptions({ page: 1, limit: 20, search: search || undefined }),
		placeholderData: (previous) => previous,
	});
	const items = useMemo(() => {
		const rows: TAssetPick[] = (assets.data?.data ?? [])
			.filter((row) => !excludeIds.includes(row.id))
			.map(({ id: rowId, code, name }) => ({ id: rowId, code, name }));
		return value && !rows.some((row) => row.id === value.id) ? [value, ...rows] : rows;
	}, [assets.data, excludeIds, value]);

	return (
		<Combobox
			items={items}
			value={value}
			onValueChange={(next: TAssetPick | null) => onChange(next)}
			isItemEqualToValue={(item: TAssetPick, candidate: TAssetPick) => item.id === candidate.id}
			itemToStringLabel={label}
			onInputValueChange={(next: string) => setQuery(next)}
			filter={null}
		>
			<ComboboxInput id={id} className={className} placeholder={placeholder} aria-invalid={invalid || undefined} showClear={value !== null} />
			<ComboboxContent>
				<ComboboxList>
					<ComboboxEmpty>{t('state.noResults')}</ComboboxEmpty>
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
