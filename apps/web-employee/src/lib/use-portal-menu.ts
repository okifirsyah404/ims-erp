import { useQuery } from '@tanstack/react-query';

import type { TPortalMenuFacts } from '@/components/sidebar/portal-nav';
import { myAdvancesQueryOptions, myContextQueryOptions } from '@/lib/portal-api';
import { myProjectsQueryOptions } from '@/lib/project-api';

/** Advance statuses that still count as open (KL-10). */
const OPEN_ADVANCE = new Set(['draft', 'submitted', 'approved', 'disbursed']);

/**
 * The facts the portal menu depends on (PK-10, KL 6.2, KL-10): freelance or
 * not, an open task in an active project, any project involvement (PIC or a
 * live task) and an advance that is not settled yet.
 *
 * @returns `null` until the portal context is loaded; the menu then shows
 * only the entries everyone has.
 */
export function usePortalMenuFacts(): TPortalMenuFacts | null {
	const context = useQuery(myContextQueryOptions);
	const projects = useQuery({ ...myProjectsQueryOptions({}), staleTime: 60_000 });
	const advances = useQuery({ ...myAdvancesQueryOptions(1), staleTime: 60_000 });
	if (!context.data) return null;
	return {
		freelance: context.data.employmentType === 'freelance',
		hasActiveTask: context.data.activeTaskProjects.length > 0,
		hasProjects: context.data.activeTaskProjects.length > 0 || (projects.data ?? []).length > 0,
		hasOpenAdvance: (advances.data?.data ?? []).some((advance) => OPEN_ADVANCE.has(advance.status)),
	};
}
