import { Link } from '@tanstack/react-router';
import { FolderKanban } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { PROJECT_KIND_ICON, PROJECT_KIND_LABEL } from '@/components/projects/project-kind-meta';
import type { TProjectBadge, TProjectKind } from '@/lib/project-api';

/** The kind of a project as a badge with its icon. */
export function ProjectKindBadge({ kind }: { kind: TProjectKind }) {
	const { t } = useTranslation(['projects', 'common']);
	const Icon = PROJECT_KIND_ICON[kind];
	return (
		<Badge variant='outline'>
			<Icon data-icon='inline-start' aria-hidden='true' />
			{t(PROJECT_KIND_LABEL[kind])}
		</Badge>
	);
}

/**
 * WA-10-3: the project a sales document belongs to (code and stage), linking
 * to the project detail. Shown in the headers of the SPH, order, invoice and
 * delivery note.
 */
export function ProjectBadge({ project }: { project: TProjectBadge }) {
	const { t } = useTranslation(['projects', 'common']);
	const stage = t(`projects:stage.${project.stage}`);
	return (
		<Badge
			variant='secondary'
			render={<Link to='/projects/$projectId' params={{ projectId: project.id }} />}
			aria-label={t('projects:badge.label', { code: project.code, stage })}
		>
			<FolderKanban data-icon='inline-start' aria-hidden='true' />
			{project.code} · {stage}
		</Badge>
	);
}
