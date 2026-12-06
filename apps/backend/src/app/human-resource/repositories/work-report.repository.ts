import { DRIZZLE_TOKEN } from '@di/provider';
import {
	employeeTasks,
	type TWorkReportReviewSelect,
	type TWorkReportSelect,
	workReportPhotos,
	workReportReviews,
	workReports,
} from '@drizzle/schemas/human-resource.schema';
import type { TTx } from '@drizzle/types';
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type { IWorkReportRepository } from '../contracts/work-report.contract';

/** Jakarta midnight of a business date, as unix-ms comparisons on `done_at` need. */
const jakartaStart = (date: string) => new Date(`${date}T00:00:00+07:00`);
const jakartaEnd = (date: string) => new Date(`${date}T23:59:59.999+07:00`);

/** Drizzle implementation of {@link IWorkReportRepository} (B-44). */
@injectable()
export class WorkReportRepository implements IWorkReportRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	listBetween(employeeIds: string[], from: string, to: string): Promise<TWorkReportSelect[]> {
		if (employeeIds.length === 0) return Promise.resolve([]);
		return this.database
			.select()
			.from(workReports)
			.where(
				and(
					inArray(workReports.employeeId, employeeIds),
					gte(workReports.reportDate, from),
					lte(workReports.reportDate, to),
					isNull(workReports.deletedAt),
				),
			)
			.orderBy(asc(workReports.reportDate));
	}

	async findByDay(employeeId: string, reportDate: string): Promise<TWorkReportSelect | null> {
		const [row] = await this.database
			.select()
			.from(workReports)
			.where(and(eq(workReports.employeeId, employeeId), eq(workReports.reportDate, reportDate), isNull(workReports.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async findById(id: string): Promise<TWorkReportSelect | null> {
		const [row] = await this.database
			.select()
			.from(workReports)
			.where(and(eq(workReports.id, id), isNull(workReports.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async upsert(data: Parameters<IWorkReportRepository['upsert']>[0]): Promise<TWorkReportSelect> {
		const now = new Date();
		const existing = await this.findByDay(data.employeeId, data.reportDate);
		if (existing) {
			const [row] = await this.database
				.update(workReports)
				.set({ ...data, updatedAt: now })
				.where(eq(workReports.id, existing.id))
				.returning();
			return row;
		}
		const [row] = await this.database
			.insert(workReports)
			.values({ ...data, createdAt: now, updatedAt: now })
			.returning();
		return row;
	}

	listPhotos(reportIds: string[]) {
		if (reportIds.length === 0) return Promise.resolve([]);
		return this.database
			.select()
			.from(workReportPhotos)
			.where(and(inArray(workReportPhotos.workReportId, reportIds), isNull(workReportPhotos.deletedAt)))
			.orderBy(asc(workReportPhotos.createdAt));
	}

	async countPhotos(reportId: string): Promise<number> {
		const [row] = await this.database
			.select({ value: count() })
			.from(workReportPhotos)
			.where(and(eq(workReportPhotos.workReportId, reportId), isNull(workReportPhotos.deletedAt)));
		return Number(row?.value ?? 0);
	}

	async addPhoto(data: Parameters<IWorkReportRepository['addPhoto']>[0]) {
		const now = new Date();
		const [row] = await this.database
			.insert(workReportPhotos)
			.values({ ...data, createdAt: now, updatedAt: now })
			.returning();
		return row;
	}

	async removePhoto(reportId: string, photoId: string): Promise<boolean> {
		const rows = await this.database
			.update(workReportPhotos)
			.set({ deletedAt: new Date(), updatedAt: new Date() })
			.where(and(eq(workReportPhotos.id, photoId), eq(workReportPhotos.workReportId, reportId), isNull(workReportPhotos.deletedAt)))
			.returning({ id: workReportPhotos.id });
		return rows.length > 0;
	}

	async findReview(employeeId: string, periodType: 'week' | 'month', periodStart: string): Promise<TWorkReportReviewSelect | null> {
		const [row] = await this.database
			.select()
			.from(workReportReviews)
			.where(
				and(
					eq(workReportReviews.employeeId, employeeId),
					eq(workReportReviews.periodType, periodType),
					eq(workReportReviews.periodStart, periodStart),
					isNull(workReportReviews.deletedAt),
				),
			)
			.limit(1);
		return row ?? null;
	}

	async latestReviews(employeeIds: string[]): Promise<TWorkReportReviewSelect[]> {
		if (employeeIds.length === 0) return [];
		// Newest period first; the service keeps the first row per employee.
		return this.database
			.select()
			.from(workReportReviews)
			.where(and(inArray(workReportReviews.employeeId, employeeIds), isNotNull(workReportReviews.scoreQuality), isNull(workReportReviews.deletedAt)))
			.orderBy(desc(workReportReviews.periodStart));
	}

	async upsertReview(
		key: Parameters<IWorkReportRepository['upsertReview']>[0],
		patch: Parameters<IWorkReportRepository['upsertReview']>[1],
		tx?: TTx,
	): Promise<TWorkReportReviewSelect> {
		const db = tx ?? this.database;
		const now = new Date();
		const existing = await this.findReview(key.employeeId, key.periodType, key.periodStart);
		if (existing) {
			const [row] = await db
				.update(workReportReviews)
				.set({ ...patch, updatedAt: now })
				.where(eq(workReportReviews.id, existing.id))
				.returning();
			return row;
		}
		const [row] = await db
			.insert(workReportReviews)
			.values({ ...key, ...patch, createdAt: now, updatedAt: now })
			.returning();
		return row;
	}

	async doneTasks(employeeIds: string[], from: string, to: string) {
		if (employeeIds.length === 0) return [];
		const rows = await this.database
			.select({ employeeId: employeeTasks.employeeId, value: count() })
			.from(employeeTasks)
			.where(
				and(
					inArray(employeeTasks.employeeId, employeeIds),
					eq(employeeTasks.status, 'done'),
					gte(employeeTasks.doneAt, jakartaStart(from)),
					lte(employeeTasks.doneAt, jakartaEnd(to)),
					isNull(employeeTasks.deletedAt),
				),
			)
			.groupBy(employeeTasks.employeeId);
		return rows.map((row) => ({ employeeId: row.employeeId, count: Number(row.value) }));
	}
}
