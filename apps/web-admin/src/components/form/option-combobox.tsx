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

/** One option of an {@link OptionCombobox}. */
export type TComboOption = {
	id: string;
	/** What the box shows once picked and what typing searches. */
	label: string;
	/** Secondary text in the list (a code, a customer); searched too. */
	hint?: string;
};

/** Whether an option matches what was typed: every word anywhere in label or hint. */
function matchesOption(option: TComboOption, query: string): boolean {
	const haystack = `${option.label} ${option.hint ?? ''}`.toLowerCase();
	return query
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.every((word) => haystack.includes(word));
}

/**
 * Searchable picker over a list the screen already holds (U-7 rule 7): one
 * box the user types into, instead of a separate "Search" input and a select.
 *
 * @remarks
 * The value is the option id (`''` when empty). Filtering happens in the
 * browser; for server-side search use `SearchableSelect` or a module picker
 * (`CustomerCombobox`, `SupplierCombobox`).
 */
export function OptionCombobox({
	id,
	options,
	value,
	onChange,
	placeholder,
	emptyLabel,
	invalid,
	required,
	disabled = false,
	className = 'w-full',
}: {
	id?: string;
	options: readonly TComboOption[];
	value: string;
	onChange: (id: string) => void;
	placeholder: string;
	/** Shown when nothing matches; defaults to "No results". */
	emptyLabel?: string;
	invalid?: boolean;
	required?: boolean;
	disabled?: boolean;
	className?: string;
}) {
	const { t } = useTranslation('common');
	const selected = useMemo(() => options.find((option) => option.id === value) ?? null, [options, value]);
	const [query, setQuery] = useState('');
	// The input shows the picked option; that text is not a search.
	const search = selected && query === selected.label ? '' : query.trim();
	const items = useMemo(() => (search === '' ? [...options] : options.filter((option) => matchesOption(option, search))), [options, search]);

	return (
		<Combobox
			items={items}
			value={selected}
			onValueChange={(next: TComboOption | null) => onChange(next?.id ?? '')}
			isItemEqualToValue={(item: TComboOption, candidate: TComboOption) => item.id === candidate.id}
			itemToStringLabel={(item: TComboOption) => item.label}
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
					<ComboboxEmpty>{emptyLabel ?? t('state.noResults')}</ComboboxEmpty>
					{items.map((option) => (
						<ComboboxItem key={option.id} value={option}>
							<span>{option.label}</span>
							{option.hint && <span className='ml-2 text-xs text-muted-foreground'>{option.hint}</span>}
						</ComboboxItem>
					))}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}
