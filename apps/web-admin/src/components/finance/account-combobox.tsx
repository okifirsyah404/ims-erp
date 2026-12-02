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
import { accountsQueryOptions, type TAccount } from '@/lib/finance-api';
import {
	ACCOUNT_SEARCH_LIMIT,
	accountLabel,
	accountSearchParams,
	type TAccountPickerFilter,
	type TAccountRef,
	useAccountLabels,
} from './account-picker';

/**
 * Read-only `code — name` label for an account stored by code (expense and
 * settlement lines, M09-2-F5). Falls back to the bare code while loading or
 * when the account is not found (e.g. archived), never an error.
 */
export function AccountCodeLabel({ code }: { code: string }) {
	const byCode = useQuery({
		...accountsQueryOptions({ page: 1, limit: ACCOUNT_SEARCH_LIMIT, search: code }),
		staleTime: 60_000,
	});
	const match = byCode.data?.rows.find((row) => row.code === code);
	return <>{match ? accountLabel(match) : code}</>;
}

/**
 * Searchable chart-of-accounts picker (M09-2, OB2).
 *
 * @remarks
 * Searches on the server (`search` on code or name, {@link ACCOUNT_SEARCH_LIMIT}
 * rows) instead of loading the whole chart, so account 150 is found by
 * typing. `filter` keeps the type/active/postable filters on the server;
 * `exclude` drops rows from a result the server cannot filter (e.g. the
 * cash/bank accounts as a counter-account). The value is an account id (or
 * code, `valueKey`); its label comes from the last pick, from
 * {@link useAccountLabels}, or from a code search.
 */
export function AccountCombobox({
	id,
	value,
	onChange,
	filter,
	exclude,
	placeholder,
	ariaLabel,
	disabled = false,
	clearable = false,
	className = 'w-full',
	valueKey = 'id',
}: {
	id?: string;
	/** The account id, or its code when `valueKey` is `'code'`. */
	value: string | null;
	/** What `value` holds; expense lines book by account code. */
	valueKey?: 'id' | 'code';
	onChange: (account: TAccountRef | null) => void;
	filter?: TAccountPickerFilter;
	exclude?: (account: TAccount) => boolean;
	placeholder?: string;
	ariaLabel?: string;
	disabled?: boolean;
	/** Shows a clear button (optional fields and filters). */
	clearable?: boolean;
	className?: string;
}) {
	const { t } = useTranslation(['finance']);
	const [query, setQuery] = useState('');
	const [picked, setPicked] = useState<TAccountRef | null>(null);
	const keyOf = (account: TAccountRef) => (valueKey === 'code' ? account.code : account.id);
	const known = value && picked && keyOf(picked) === value ? picked : null;
	const lookupIds = useMemo(
		() => (valueKey === 'id' && value && !known ? [value] : []),
		[valueKey, value, known],
	);
	const labels = useAccountLabels(lookupIds);
	// Code-keyed values (expense lines store the code) resolve through `search`.
	const byCode = useQuery({
		...accountsQueryOptions({ page: 1, limit: ACCOUNT_SEARCH_LIMIT, search: value ?? '' }),
		enabled: valueKey === 'code' && Boolean(value) && !known,
		staleTime: 60_000,
	});
	const selected = useMemo<TAccountRef | null>(() => {
		if (!value) return null;
		if (known) return known;
		if (valueKey === 'id') return labels.get(value) ?? null;
		const match = byCode.data?.rows.find((row) => row.code === value);
		return match ? { id: match.id, code: match.code, name: match.name } : null;
	}, [value, known, valueKey, labels, byCode.data]);
	// The input shows the picked label; that text is not a search.
	const search = useDeferredValue(selected && query === accountLabel(selected) ? '' : query);
	const accounts = useQuery({
		...accountsQueryOptions(accountSearchParams(search, filter)),
		placeholderData: (previous) => previous,
	});

	const items = useMemo(() => {
		const rows: TAccountRef[] = (accounts.data?.rows ?? [])
			.filter((row) => !exclude?.(row))
			.map(({ id: rowId, code, name }) => ({ id: rowId, code, name }));
		return selected && !rows.some((row) => row.id === selected.id) ? [selected, ...rows] : rows;
	}, [accounts.data, exclude, selected]);

	return (
		<Combobox
			items={items}
			value={selected}
			onValueChange={(next: TAccountRef | null) => {
				setPicked(next);
				onChange(next);
			}}
			isItemEqualToValue={(item: TAccountRef, candidate: TAccountRef) => item.id === candidate.id}
			itemToStringLabel={accountLabel}
			onInputValueChange={(next: string) => setQuery(next)}
			filter={null}
			disabled={disabled}
		>
			<ComboboxInput
				id={id}
				className={className}
				placeholder={placeholder ?? t('finance:accountPicker.placeholder')}
				aria-label={ariaLabel ?? t('finance:accountPicker.placeholder')}
				disabled={disabled}
				showClear={clearable && selected !== null}
			/>
			<ComboboxContent>
				<ComboboxList>
					<ComboboxEmpty>{t('finance:accountPicker.empty')}</ComboboxEmpty>
					{items.map((item) => (
						<ComboboxItem key={item.id} value={item}>
							{accountLabel(item)}
						</ComboboxItem>
					))}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}
