import { z } from 'zod';
import { MEAL_ZONES, SITE_ATTENDANCE_STATUSES } from '@drizzle/schemas/project.schema';

/**
 * Request schemas of the employee portal's project routes.
 *
 * @remarks
 * No route accepts an `employeeId` or a `userId`: the guard resolves those from
 * the session. Coordinates are validated here (the PostGIS expressions cannot
 * throw on out-of-range input), and the selfie is mandatory on check-in.
 */

const optionalText = (max: number, description?: string) => {
	const text = z.string().trim().max(max);
	return (description ? text.describe(description) : text).nullish().transform((value) => (value ? value : null));
};

const latitude = z.coerce.number().min(-90).max(90).describe('Latitude of the phone, decimal degrees (-90 to 90)');
const longitude = z.coerce.number().min(-180).max(180).describe('Longitude of the phone, decimal degrees (-180 to 180)');
const accuracy = z.coerce
	.number()
	.min(0)
	.max(100_000)
	.nullish()
	.transform((value) => value ?? null)
	.describe('GPS accuracy reported by the phone, metres');

const page = {
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
};

export const siteAttendanceListQuerySchema = z.object({
	...page,
	projectId: z.uuid().optional().describe('Only visits on this project'),
	period: z
		.string()
		.regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM')
		.optional()
		.describe('Only visits in this month, `YYYY-MM` (business date)'),
	status: z.enum(SITE_ATTENDANCE_STATUSES).optional().describe('Only visits with this verification status'),
});

/**
 * The admin list of every site visit (PK-9, KL 6.4): business-date range
 * (Asia/Jakarta days; the screen opens on today), person and project.
 */
export const siteAttendanceAdminListQuerySchema = z
	.object({
		...page,
		from: z.iso.date().optional().describe('First business date, `YYYY-MM-DD` (inclusive)'),
		to: z.iso.date().optional().describe('Last business date, `YYYY-MM-DD` (inclusive); not before `from`'),
		projectId: z.uuid().optional().describe('Only visits on this project'),
		employeeId: z.uuid().optional().describe('Only visits of this employee'),
		status: z.enum(SITE_ATTENDANCE_STATUSES).optional().describe('Only visits with this verification status'),
		sort: z.enum(['businessDate', 'checkInAt', 'status', 'createdAt']).default('createdAt').describe('Sort column'),
		order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
	})
	.refine((query) => !query.from || !query.to || query.from <= query.to, {
		message: 'from must not be after to',
		path: ['to'],
	});

export const siteCheckInSchema = z.object({
	projectId: z.uuid().describe('Project the visit is for; the caller must be its PIC or hold a live task in it'),
	latitude,
	longitude,
	accuracyMeters: accuracy,
	note: optionalText(500, 'Short note'),
	/** B-48 (BP-2): the employee picks the meal-allowance zone of the day. */
	mealZone: z.enum(MEAL_ZONES).describe('In town or out of town, for the daily meal allowance (Settings -> Travel)'),
	/** Mandatory proof of presence; the GPS claim is worthless without it. */
	selfie: z.instanceof(File).describe('Mandatory selfie: JPG, PNG or WebP, at most 5 MB (type is detected from the content)'),
});

/** The text fields of the check-in form (the selfie is documented separately). */
export const siteCheckInFieldsSchema = siteCheckInSchema.omit({ selfie: true });

export const siteCheckOutSchema = z.object({
	latitude,
	longitude,
	accuracyMeters: accuracy,
	note: optionalText(500, 'Short note'),
});

export const siteAttendanceIdParamSchema = z.object({ id: z.uuid().describe('Site visit (attendance) id') });

/** B-48: the corrected zone of one verified visit (PIC / owner). */
export const siteVisitMealZoneSchema = z.object({
	mealZone: z.enum(MEAL_ZONES).describe('In town or out of town'),
});

export type TSiteAttendanceListQuery = z.output<typeof siteAttendanceListQuerySchema>;
export type TSiteCheckInBody = z.output<typeof siteCheckInSchema>;
export type TSiteCheckOutBody = z.output<typeof siteCheckOutSchema>;
export type TSiteAttendanceAdminListQuery = z.output<typeof siteAttendanceAdminListQuerySchema>;
export type TSiteVisitMealZoneBody = z.output<typeof siteVisitMealZoneSchema>;
