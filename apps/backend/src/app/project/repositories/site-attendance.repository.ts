import { DRIZZLE_TOKEN } from '@di/provider';
import {
	type MealZone,
	projects,
	siteAttendances,
	type TSiteAttendanceSelect,
} from '@drizzle/schemas/project.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { and, asc, count, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import { paginationResult } from '@utils/pagination.util';
import { orderByColumns } from '@utils/sort-order.util';
import type { TSiteAttendanceAdminListQuery, TSiteAttendanceListQuery } from '../contracts/site-attendance.contract';
import type {
	ISiteAttendanceRepository,
	TSiteAttendanceData,
} from '../contracts/site-attendance.repository.interface';

/**
 * Drizzle implementation of {@link ISiteAttendanceRepository}.
 *
 * @remarks
 * Owns `project.site_attendances` only. The distance is measured by the
 * location module (PostGIS on `location.addresses`) and the radius comes
 * from the project and its sites (DB-3-3); no company-wide setting.
 */
@injectable()
export class SiteAttendanceRepository implements ISiteAttendanceRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	async verifiedDays(employeeIds: string[], from: string, to: string) {
		if (employeeIds.length === 0) return [];
		return this.database
			.select({
				employeeId: siteAttendances.employeeId,
				businessDate: siteAttendances.businessDate,
				projectId: siteAttendances.projectId,
				projectCode: projects.code,
			})
			.from(siteAttendances)
			.innerJoin(projects, eq(projects.id, siteAttendances.projectId))
			.where(
				and(
					inArray(siteAttendances.employeeId, employeeIds),
					eq(siteAttendances.status, 'verified'),
					isNull(siteAttendances.deletedAt),
					gte(siteAttendances.businessDate, from),
					lte(siteAttendances.businessDate, to),
				),
			)
			.orderBy(asc(siteAttendances.businessDate));
	}

	async mealDays(projectId: string) {
		return this.database
			.select({
				id: siteAttendances.id,
				employeeId: siteAttendances.employeeId,
				businessDate: siteAttendances.businessDate,
				mealZone: siteAttendances.mealZone,
			})
			.from(siteAttendances)
			.where(
				and(
					eq(siteAttendances.projectId, projectId),
					eq(siteAttendances.status, 'verified'),
					isNull(siteAttendances.deletedAt),
				),
			)
			.orderBy(desc(siteAttendances.businessDate), asc(siteAttendances.checkInAt));
	}

	async setMealZone(id: string, mealZone: MealZone): Promise<TSiteAttendanceSelect | null> {
		const [row] = await this.database
			.update(siteAttendances)
			.set({ mealZone, updatedAt: new Date() })
			.where(and(eq(siteAttendances.id, id), isNull(siteAttendances.deletedAt)))
			.returning();
		return row ?? null;
	}

	async findById(id: string): Promise<TSiteAttendanceSelect | null> {
		const [row] = await this.database
			.select()
			.from(siteAttendances)
			.where(and(eq(siteAttendances.id, id), isNull(siteAttendances.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async findDay(projectId: string, employeeId: string, date: string): Promise<TSiteAttendanceSelect | null> {
		const [row] = await this.database
			.select()
			.from(siteAttendances)
			.where(
				and(
					eq(siteAttendances.projectId, projectId),
					eq(siteAttendances.employeeId, employeeId),
					eq(siteAttendances.businessDate, date),
					isNull(siteAttendances.deletedAt),
				),
			)
			.limit(1);
		return row ?? null;
	}

	async create(data: TSiteAttendanceData): Promise<TSiteAttendanceSelect> {
		const now = new Date();
		const [row] = await this.database
			.insert(siteAttendances)
			.values({ ...data, createdAt: now, updatedAt: now })
			.returning();
		return row!;
	}

	async checkOut(
		id: string,
		data: { at: Date; latitude: number; longitude: number; accuracyMeters: number | null; note: string | null },
	): Promise<TSiteAttendanceSelect | null> {
		const [row] = await this.database
			.update(siteAttendances)
			.set({
				checkOutAt: data.at,
				checkOutLatitude: String(data.latitude),
				checkOutLongitude: String(data.longitude),
				accuracyMeters: data.accuracyMeters === null ? undefined : String(data.accuracyMeters),
				note: data.note ?? undefined,
				updatedAt: new Date(),
			})
			.where(and(eq(siteAttendances.id, id), isNull(siteAttendances.checkOutAt), isNull(siteAttendances.deletedAt)))
			.returning();
		return row ?? null;
	}

	private where(query: TSiteAttendanceListQuery) {
		const period = query.period;
		const range = period
			? {
					start: `${period}-01`,
					end: `${period}-${String(new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`,
				}
			: null;
		return and(
			isNull(siteAttendances.deletedAt),
			query.projectId ? eq(siteAttendances.projectId, query.projectId) : undefined,
			query.status ? eq(siteAttendances.status, query.status) : undefined,
			range ? gte(siteAttendances.businessDate, range.start) : undefined,
			range ? lte(siteAttendances.businessDate, range.end) : undefined,
		);
	}

	private async paginate(
		where: ReturnType<SiteAttendanceRepository['where']>,
		query: {
			page: number;
			limit: number;
			sort?: 'businessDate' | 'checkInAt' | 'status' | 'createdAt';
			order?: 'asc' | 'desc';
		},
	) {
		const [{ value: total }] = await this.database
			.select({ value: count() })
			.from(siteAttendances)
			.where(where);
		const data = await this.database
			.select()
			.from(siteAttendances)
			.where(where)
			.orderBy(
				...orderByColumns(
					{
						businessDate: siteAttendances.businessDate,
						checkInAt: siteAttendances.checkInAt,
						status: siteAttendances.status,
						createdAt: siteAttendances.createdAt,
					},
					siteAttendances.id,
					query.sort ?? 'createdAt',
					query.order ?? 'desc',
				),
			)
			.limit(query.limit)
			.offset((query.page - 1) * query.limit);
		return paginationResult({ page: query.page, limit: query.limit }, Number(total ?? 0), data) satisfies TPaginationResult<TSiteAttendanceSelect>;
	}

	paginateForEmployee(employeeId: string, query: TSiteAttendanceListQuery): Promise<TPaginationResult<TSiteAttendanceSelect>> {
		return this.paginate(and(this.where(query), eq(siteAttendances.employeeId, employeeId)), query);
	}

	paginateForOrganization(
		organizationId: string,
		query: TSiteAttendanceAdminListQuery,
	): Promise<TPaginationResult<TSiteAttendanceSelect>> {
		const where = and(
			isNull(siteAttendances.deletedAt),
			eq(siteAttendances.organizationId, organizationId),
			query.from ? gte(siteAttendances.businessDate, query.from) : undefined,
			query.to ? lte(siteAttendances.businessDate, query.to) : undefined,
			query.projectId ? eq(siteAttendances.projectId, query.projectId) : undefined,
			query.employeeId ? eq(siteAttendances.employeeId, query.employeeId) : undefined,
			query.status ? eq(siteAttendances.status, query.status) : undefined,
		);
		return this.paginate(where, { page: query.page, limit: query.limit });
	}

	paginateForProject(projectId: string, query: TSiteAttendanceListQuery): Promise<TPaginationResult<TSiteAttendanceSelect>> {
		return this.paginate(and(this.where(query), eq(siteAttendances.projectId, projectId)), query);
	}

	async visitedProjectIds(organizationId: string): Promise<string[]> {
		const rows = await this.database
			.selectDistinct({ projectId: siteAttendances.projectId })
			.from(siteAttendances)
			.where(and(isNull(siteAttendances.deletedAt), eq(siteAttendances.organizationId, organizationId)));
		return rows.map((row) => row.projectId);
	}
}

