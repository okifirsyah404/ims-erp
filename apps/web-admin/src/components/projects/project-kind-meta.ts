import { type LucideIcon, PackageCheck, Wrench } from 'lucide-react';

import type { TProjectKind } from '@/lib/project-api';

/** BE-3-6 (owner 2026-12-07): the icon of each project kind. */
export const PROJECT_KIND_ICON: Record<TProjectKind, LucideIcon> = {
	with_installation: Wrench,
	without_installation: PackageCheck,
};

/** Locale keys of each kind (literal, so the dead-key scan sees them). */
export const PROJECT_KIND_LABEL = {
	with_installation: 'projects:kind.withInstallation',
	without_installation: 'projects:kind.withoutInstallation',
} as const satisfies Record<TProjectKind, string>;

/** One-line description of each kind (SPH form cards, change-kind dialog). */
export const PROJECT_KIND_HINT = {
	with_installation: 'projects:kindHint.withInstallation',
	without_installation: 'projects:kindHint.withoutInstallation',
} as const satisfies Record<TProjectKind, string>;
