import type { TTx } from '@drizzle/types';
import type {
	TWorkReportInsert,
	TWorkReportPhotoSelect,
	TWorkReportReviewInsert,
	TWorkReportReviewSelect,
	TWorkReportSelect,
	WorkReportPeriodType,
} from '@drizzle/schemas/human-resource.schema';
import { WORK_REPORT_PERIOD_TYPES } from '@drizzle/schemas/human-resource.schema';
import { z } from 'zod';

/**
 * Request schemas and persistence port of the daily work report (B-44,
 * LK-1 to LK-6). Business dates are Jakarta `YYYY-MM-DD` strings.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

/** The employee's daily report (portal). */
export const workReportBodySchema = z.object({
	reportDate: z.iso.date(),
	workDone: z.string().trim().min(1).max(4000),
	projectId: z.uuid().nullish(),
	taskId: z.uuid().nullish(),
	hoursWorked: z.number().min(0).max(24).multipleOf(0.25).default(0),
	obstacles: optionalText(2000),
	planTomorrow: optionalText(2000),
});

/** Multipart: one photo for a report. */
export const workReportPhotoSchema = z.object({ file: z.instanceof(File) });

/** The caller's own reports between two dates (default: the last 14 days). */
export const myWorkReportQuerySchema = z.object({
	from: z.iso.date().optional(),
	to: z.iso.date().optional(),
});

/** HR / owner view: who filed and who did not, at most 62 days. */
export const workReportRecapQuerySchema = z
	.object({ from: z.iso.date(), to: z.iso.date() })
	.refine((value) => value.from <= value.to, { message: 'from must not be after to', path: ['to'] })
	.refine((value) => (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000 <= 62, {
		message: 'The period is at most 62 days',
		path: ['to'],
	});

/** A weekly or monthly report, from any date inside it. */
export const workReportPeriodQuerySchema = z.object({
	periodType: z.enum(WORK_REPORT_PERIOD_TYPES),
	date: z.iso.date(),
});

/** The employee adds their summary and plan to a period (LK-4). */
export const workReportSummarySchema = z.object({
	periodType: z.enum(WORK_REPORT_PERIOD_TYPES),
	date: z.iso.date(),
	summary: optionalText(4000),
	plan: optionalText(4000),
});

const score = z.number().int().min(1).max(5);
/** The owner's scores (LK-5, LK-6): 1 to 5 per aspect and a comment. */
export const workReportReviewSchema = z.object({
	periodType: z.enum(WORK_REPORT_PERIOD_TYPES),
	date: z.iso.date(),
	scores: z.object({ attendance: score, timeliness: score, quality: score, completeness: score }),
	comment: optionalText(4000),
});

export type TWorkReportBody = z.output<typeof workReportBodySchema>;
export type TWorkReportSummaryBody = z.output<typeof workReportSummarySchema>;
export type TWorkReportReviewBody = z.output<typeof workReportReviewSchema>;

/** Persistence port of `human_resource.work_reports`, `work_report_photos` and `work_report_reviews`. */
export interface IWorkReportRepository {
	/** Live reports of some employees between two dates. */
	listBetween(employeeIds: string[], from: string, to: string): Promise<TWorkReportSelect[]>;
	findByDay(employeeId: string, reportDate: string): Promise<TWorkReportSelect | null>;
	findById(id: string): Promise<TWorkReportSelect | null>;
	/** Inserts or updates the live report of an employee on a date. */
	upsert(data: Omit<TWorkReportInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>): Promise<TWorkReportSelect>;
	listPhotos(reportIds: string[]): Promise<TWorkReportPhotoSelect[]>;
	countPhotos(reportId: string): Promise<number>;
	addPhoto(data: { workReportId: string; storageKey: string; fileName: string; contentType: string; sizeBytes: number }): Promise<TWorkReportPhotoSelect>;
	removePhoto(reportId: string, photoId: string): Promise<boolean>;
	findReview(employeeId: string, periodType: WorkReportPeriodType, periodStart: string): Promise<TWorkReportReviewSelect | null>;
	/** U-22: the latest scored review of each employee (any period), for the list. */
	latestReviews(employeeIds: string[]): Promise<TWorkReportReviewSelect[]>;
	/** Inserts or updates the live review row of a period (only the given fields change). */
	upsertReview(
		key: { employeeId: string; organizationId: string | null; periodType: WorkReportPeriodType; periodStart: string; periodEnd: string },
		patch: Partial<Omit<TWorkReportReviewInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>>,
		tx?: TTx,
	): Promise<TWorkReportReviewSelect>;
	/** HR tasks marked done between two dates, per employee. */
	doneTasks(employeeIds: string[], from: string, to: string): Promise<{ employeeId: string; count: number }[]>;
}
