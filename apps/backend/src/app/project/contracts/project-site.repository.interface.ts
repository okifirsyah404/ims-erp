import type { TProjectSiteInsert, TProjectSiteSelect } from '@drizzle/schemas/project.schema';
import type { TTx } from '@drizzle/types';

/** Insert shape: the repository stamps the timestamps. */
export type TProjectSiteData = Omit<TProjectSiteInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** Columns a site update may change. */
export type TProjectSitePatch = Partial<Pick<TProjectSiteInsert, 'label' | 'attendanceRadiusMeters' | 'isActive'>>;

/**
 * Persistence port of `project.project_sites` (DB-3-3, live rows only).
 *
 * @remarks
 * The address and its point live in `location.addresses` and are written
 * through the location contract; this table keeps the label, the optional
 * radius override and the active flag.
 */
export interface IProjectSiteRepository {
	/** Live sites of a project, oldest first (active and inactive). */
	listByProject(projectId: string, tx?: TTx): Promise<TProjectSiteSelect[]>;
	/** Live sites with these ids (any project). */
	findByIds(ids: string[]): Promise<TProjectSiteSelect[]>;
	/** One live site of the project, or `null`. */
	findInProject(projectId: string, siteId: string, tx?: TTx): Promise<TProjectSiteSelect | null>;
	create(data: TProjectSiteData, tx?: TTx): Promise<TProjectSiteSelect>;
	update(siteId: string, patch: TProjectSitePatch, tx?: TTx): Promise<TProjectSiteSelect | null>;
	/** Soft delete; `false` when it was already gone. */
	softDelete(siteId: string, tx?: TTx): Promise<boolean>;
}
