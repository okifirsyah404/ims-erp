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
import { projectsQueryOptions } from '@/lib/project-api';

type TProjectRef = { id: string; code: string; title: string };

const label = (project: TProjectRef) => `${project.code} — ${project.title}`;

/**
 * Searchable picker of active projects (RF-12): code and title, never the id.
 * Searches on the server (`GET /projects?search=`), 20 rows at a time.
 */
export function ProjectCombobox({
	id,
	value,
	onChange,
	invalid,
}: {
	id: string;
	value: string;
	onChange: (projectId: string) => void;
	invalid?: boolean;
}) {
	const { t } = useTranslation(['finance']);
	const [query, setQuery] = useState('');
	const [picked, setPicked] = useState<TProjectRef | null>(null);
	const selected = picked && picked.id === value ? picked : null;
	const search = useDeferredValue(selected && query === label(selected) ? '' : query);
	const projects = useQuery({
		...projectsQueryOptions({ page: 1, limit: 20, status: 'active', search: search.trim() || undefined }),
		placeholderData: (previous) => previous,
	});
	const items = useMemo(() => {
		const rows: TProjectRef[] = (projects.data?.rows ?? []).map(({ id: rowId, code, title }) => ({ id: rowId, code, title }));
		return selected && !rows.some((row) => row.id === selected.id) ? [selected, ...rows] : rows;
	}, [projects.data, selected]);

	return (
		<Combobox
			items={items}
			value={selected}
			onValueChange={(next: TProjectRef | null) => {
				setPicked(next);
				onChange(next?.id ?? '');
			}}
			isItemEqualToValue={(item: TProjectRef, candidate: TProjectRef) => item.id === candidate.id}
			itemToStringLabel={label}
			onInputValueChange={(next: string) => setQuery(next)}
			filter={null}
		>
			<ComboboxInput
				id={id}
				className='w-full'
				placeholder={t('finance:investor.projectFund.projectPlaceholder')}
				aria-invalid={invalid || undefined}
			/>
			<ComboboxContent>
				<ComboboxList>
					<ComboboxEmpty>{t('finance:investor.projectFund.projectEmpty')}</ComboboxEmpty>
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
