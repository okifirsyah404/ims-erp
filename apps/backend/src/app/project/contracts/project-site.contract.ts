import { z } from 'zod';
import { MAX_ATTENDANCE_RADIUS_METERS, type TProjectSiteSelect } from '@drizzle/schemas/project.schema';
import type { TAddressView } from '@app/location/contracts/address.repository.interface';
import { docId, docTimestamp } from '@http/openapi-fields';

/**
 * Project sites (DB-3-3, BE-3-3): request and response shapes of
 * `/projects/:id/sites` and the employee portal's `/projects/me/:id/sites`.
 *
 * @remarks
 * Radii are integers in metres, `> 0` and at most
 * {@link MAX_ATTENDANCE_RADIUS_METERS}; the API never takes a unit (the web
 * converts km to m). A site's point is required: check-in cannot use a site
 * without one.
 */

/** A radius in metres: integer, `1..MAX_ATTENDANCE_RADIUS_METERS`. */
export const attendanceRadiusSchema = z
	.number()
	.int()
	.min(1)
	.max(MAX_ATTENDANCE_RADIUS_METERS)
	.describe(`Radius in metres, an integer from 1 to ${MAX_ATTENDANCE_RADIUS_METERS} (no unit; the web converts km to m)`);

const optionalText = (max: number, description: string) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null))
		.describe(description);

const latitude = z.number().min(-90).max(90).describe('Latitude of the site point, decimal degrees (-90 to 90)');
const longitude = z.number().min(-180).max(180).describe('Longitude of the site point, decimal degrees (-180 to 180)');

/** The address fields of a site (written to `location.addresses` through the location contract). */
const siteAddressFields = {
	addressLine: z.string().trim().min(1).max(500).describe('Street address of the site'),
	villageId: z.uuid().nullish().transform((value) => value ?? null).describe('Village of the location master; resolves the district, regency and province'),
	postalCode: optionalText(10, 'Postal code'),
	rt: optionalText(8, 'RT'),
	rw: optionalText(8, 'RW'),
	contactName: optionalText(200, 'Contact person on site'),
	contactPhone: optionalText(30, 'Phone of the contact person on site'),
};

/** `POST /projects/:id/sites`. */
export const createProjectSiteSchema = z.object({
	label: z.string().trim().min(1).max(100).describe('Site name shown to staff, e.g. `Gedung A`'),
	...siteAddressFields,
	latitude,
	longitude,
	radiusMeters: attendanceRadiusSchema
		.nullish()
		.transform((value) => value ?? null)
		.describe(`Own check-in radius in metres (1 to ${MAX_ATTENDANCE_RADIUS_METERS}); omitted or null = follow the project radius`),
	isDefault: z
		.boolean()
		.optional()
		.describe("Make it the project's default site; the first site of a project is always the default"),
});

/** `PATCH /projects/:id/sites/:siteId`: only the fields sent change. */
export const updateProjectSiteSchema = z.object({
	label: z.string().trim().min(1).max(100).optional().describe('Site name shown to staff'),
	addressLine: z.string().trim().min(1).max(500).optional().describe('Street address of the site'),
	villageId: z.uuid().nullish().describe('Village of the location master; null clears it'),
	postalCode: optionalText(10, 'Postal code').optional(),
	rt: optionalText(8, 'RT').optional(),
	rw: optionalText(8, 'RW').optional(),
	contactName: optionalText(200, 'Contact person on site').optional(),
	contactPhone: optionalText(30, 'Phone of the contact person on site').optional(),
	latitude: latitude.optional(),
	longitude: longitude.optional(),
	radiusMeters: attendanceRadiusSchema
		.nullable()
		.optional()
		.describe(`Own check-in radius in metres (1 to ${MAX_ATTENDANCE_RADIUS_METERS}); null clears it so the site follows the project radius again; omitted = unchanged`),
	isActive: z.boolean().optional().describe('An inactive site is not measured at check-in'),
}).refine((body) => (body.latitude === undefined) === (body.longitude === undefined), {
	message: 'Send latitude and longitude together',
	path: ['longitude'],
});

export const projectSiteParamSchema = z.object({
	id: z.uuid().describe('Project id'),
	siteId: z.uuid().describe('Site id'),
});

export type TCreateProjectSiteRequest = z.output<typeof createProjectSiteSchema>;
export type TUpdateProjectSiteRequest = z.output<typeof updateProjectSiteSchema>;

/** One site as the admin screens see it. */
export type TProjectSiteView = TProjectSiteSelect & {
	/** The override, or `null` when the site follows the project. */
	radiusMeters: number | null;
	/** `coalesce(site radius, project radius)`. */
	effectiveRadiusMeters: number;
	/** The address carries the `default` tag. */
	isDefault: boolean;
	address: TAddressView | null;
};

/** One active site with a point, as the employee portal sees it. */
export type TPortalProjectSite = {
	id: string;
	label: string;
	latitude: number;
	longitude: number;
	/** Effective radius in metres. */
	radiusMeters: number;
	isDefault: boolean;
};

/* ------------------------------------------------------------------------ *
 * Response documentation
 * ------------------------------------------------------------------------ */

const siteAddressSchema = z
	.object({
		id: docId('Address id'),
		ownerType: z.string().describe('Polymorphic owner kind (`project`)'),
		ownerId: docId('Owning project'),
		tags: z.array(z.string()).describe('Canonical tags: `site`, plus `default` on the default site'),
		isDefault: z.boolean().describe('Derived from the `default` tag'),
		label: z.string().nullable(),
		addressLine: z.string(),
		villageId: docId('Village of the location master').nullable(),
		postalCode: z.string().nullable(),
		contactName: z.string().nullable(),
		contactPhone: z.string().nullable(),
		rt: z.string().nullable(),
		rw: z.string().nullable(),
		latitude: z.string().nullable().describe('Decimal string with seven decimals'),
		longitude: z.string().nullable().describe('Decimal string with seven decimals'),
		point: z.object({ x: z.number(), y: z.number() }).nullable().describe('PostGIS point (x = longitude, y = latitude)'),
		villagePath: z
			.object({
				villageId: docId('Village id'),
				villageName: z.string(),
				districtId: docId('District id').nullable(),
				districtName: z.string().nullable(),
				regencyId: docId('Regency id').nullable(),
				regencyName: z.string().nullable(),
				provinceId: docId('Province id').nullable(),
				provinceName: z.string().nullable(),
			})
			.nullable()
			.describe('Resolved village → province path, or null without a village'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.describe('The address of a project site (shared `location.addresses` row)')
	.meta({ id: 'ProjectSiteAddress' });

/** `data` of the site routes. */
export const projectSiteSchema = z
	.object({
		id: docId('Site id'),
		projectId: docId('Project id'),
		addressId: z.string().nullable().describe('The `location.addresses` row of the site'),
		label: z.string().describe('Site name shown to staff'),
		attendanceRadiusMeters: z.number().int().nullable().describe('Stored override in metres (same as `radiusMeters`)'),
		isActive: z.boolean().describe('Inactive sites are not measured at check-in'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		radiusMeters: z.number().int().nullable().describe('Own radius in metres, or null when the site follows the project radius'),
		effectiveRadiusMeters: z.number().int().describe('The radius used at check-in: the own radius, else the project radius'),
		isDefault: z.boolean().describe("The project's default site (its address carries the `default` tag)"),
		address: siteAddressSchema.nullable().describe('The site address with its point'),
	})
	.describe('A project site')
	.meta({ id: 'ProjectSite' });

/** `data` item of `GET /projects/me/:id/sites`. */
export const portalProjectSiteSchema = z
	.object({
		id: docId('Site id'),
		label: z.string().describe('Site name'),
		latitude: z.number().describe('Latitude of the site point'),
		longitude: z.number().describe('Longitude of the site point'),
		radiusMeters: z.number().int().describe('Effective check-in radius in metres (the site radius, else the project radius)'),
		isDefault: z.boolean().describe("The project's default site"),
	})
	.describe('An active project site with a map point')
	.meta({ id: 'FieldPortalProjectSite' });
