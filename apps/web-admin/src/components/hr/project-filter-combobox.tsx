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

/** A project option of a filter: only what the picker shows. */
export type TProjectOption = { id: string; code: string; title: string };

/** Whether a project matches what was typed: code or title, every word anywhere. */
export function matchesProject(project: TProjectOption, query: string): boolean {
	const haystack = `${project.code} ${project.title}`.toLowerCase();
	return query
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.every((word) => haystack.includes(word));
}

/**
 * Searchable project filter (U-19, the U-18 pattern for projects).
 *
 * @remarks
 * The caller passes the options, so a screen can take them from a route its
 * own permission allows (the site-visit screen reads them from the visits,
 * not from `GET /projects`). The empty value means "every project", shown as
 * the placeholder, and a clear button returns to it.
 */
export function ProjectFilterCombobox({
	projects,
	value,
	onChange,
	allLabel,
	className,
}: {
	projects: readonly TProjectOption[];
	value: string;
	onChange: (value: string) => void;
	allLabel: string;
	className?: string;
}) {
	const { t } = useTranslation('hr');
	const selected = useMemo(() => projects.find((project) => project.id === value) ?? null, [projects, value]);
	const [query, setQuery] = useState('');
	const label = (project: TProjectOption) => `${project.code} · ${project.title}`;
	const search = selected && query === label(selected) ? '' : query.trim();
	const items = useMemo(() => (search === '' ? [...projects] : projects.filter((project) => matchesProject(project, search))), [projects, search]);

	return (
		<Combobox
			items={items}
			value={selected}
			onValueChange={(next: TProjectOption | null) => onChange(next?.id ?? '')}
			isItemEqualToValue={(item: TProjectOption, candidate: TProjectOption) => item.id === candidate.id}
			itemToStringLabel={label}
			onInputValueChange={(next: string) => setQuery(next)}
			filter={null}
		>
			<ComboboxInput className={className ?? 'w-full'} placeholder={allLabel} aria-label={t('siteVisits.project')} showClear={selected !== null} />
			<ComboboxContent>
				<ComboboxList>
					<ComboboxEmpty>{t('pick.projectEmpty')}</ComboboxEmpty>
					{items.map((project) => (
						<ComboboxItem key={project.id} value={project}>
							<span className='font-mono text-xs text-muted-foreground'>{project.code}</span>
							<span className='ml-2'>{project.title}</span>
						</ComboboxItem>
					))}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}
