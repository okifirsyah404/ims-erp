import { DRIZZLE_TOKEN } from '@di/provider';
import { projectSites, type TProjectSiteSelect } from '@drizzle/schemas/project.schema';
import type { TTx } from '@drizzle/types';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type {
	IProjectSiteRepository,
	TProjectSiteData,
	TProjectSitePatch,
} from '../contracts/project-site.repository.interface';

/** Drizzle implementation of {@link IProjectSiteRepository}. */
@injectable()
export class ProjectSiteRepository implements IProjectSiteRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	listByProject(projectId: string, tx?: TTx): Promise<TProjectSiteSelect[]> {
		return (tx ?? this.database)
			.select()
			.from(projectSites)
			.where(and(eq(projectSites.projectId, projectId), isNull(projectSites.deletedAt)))
			.orderBy(asc(projectSites.createdAt), asc(projectSites.id));
	}

	async findByIds(ids: string[]): Promise<TProjectSiteSelect[]> {
		if (ids.length === 0) return [];
		return this.database
			.select()
			.from(projectSites)
			.where(and(inArray(projectSites.id, ids), isNull(projectSites.deletedAt)));
	}

	async findInProject(projectId: string, siteId: string, tx?: TTx): Promise<TProjectSiteSelect | null> {
		const [row] = await (tx ?? this.database)
			.select()
			.from(projectSites)
			.where(and(eq(projectSites.id, siteId), eq(projectSites.projectId, projectId), isNull(projectSites.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async create(data: TProjectSiteData, tx?: TTx): Promise<TProjectSiteSelect> {
		const now = new Date();
		const [row] = await (tx ?? this.database)
			.insert(projectSites)
			.values({ ...data, createdAt: now, updatedAt: now })
			.returning();
		return row!;
	}

	async update(siteId: string, patch: TProjectSitePatch, tx?: TTx): Promise<TProjectSiteSelect | null> {
		const [row] = await (tx ?? this.database)
			.update(projectSites)
			.set({ ...patch, updatedAt: new Date() })
			.where(and(eq(projectSites.id, siteId), isNull(projectSites.deletedAt)))
			.returning();
		return row ?? null;
	}

	async softDelete(siteId: string, tx?: TTx): Promise<boolean> {
		const now = new Date();
		const rows = await (tx ?? this.database)
			.update(projectSites)
			.set({ deletedAt: now, updatedAt: now })
			.where(and(eq(projectSites.id, siteId), isNull(projectSites.deletedAt)))
			.returning({ id: projectSites.id });
		return rows.length > 0;
	}
}
