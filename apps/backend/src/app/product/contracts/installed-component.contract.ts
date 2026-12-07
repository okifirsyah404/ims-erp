import { z } from 'zod';
import { INSTALL_REMOVAL_REASONS } from '@drizzle/schemas/product.schema';
import { docId, docTimestamp } from '@http/openapi-fields';

/**
 * Request and response schemas of the installed components of a product unit
 * (`/products/:id/units/:unitId/installed-components`, BE-10-1).
 */

const booleanQuery = z
	.union([z.boolean(), z.enum(['true', 'false'])])
	.transform((value) => value === true || value === 'true');

/** `GET …/installed-components` query. */
export const installedComponentListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, starting at 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page (1-100)'),
	includeRemoved: booleanQuery.optional().describe('`true` also lists the removed installs (history); default only the current ones'),
	search: z.string().trim().min(1).optional().describe('Case-insensitive partial match on the component serial number or component name'),
	sortBy: z.enum(['installedAt', 'removedAt']).optional().describe('Sort column (default `installedAt`)'),
	sortDir: z.enum(['asc', 'desc']).optional().describe('Sort direction (default `desc`, newest first)'),
});
export type TInstalledComponentListQuery = z.infer<typeof installedComponentListQuerySchema>;

/** `POST …/installed-components` body. */
export const installComponentSchema = z
	.object({
		componentUnitId: z.uuid().describe('Component unit to install; must be `in_stock` and not installed elsewhere'),
		notes: z.string().trim().max(2000).nullable().optional(),
		acknowledgeIncompatible: z
			.boolean()
			.optional()
			.describe('`true` installs a component outside the product composition (owner decision 2026-12-05); without it such an install answers 409 `product.componentNotInComposition`'),
	})
	.strict();
export type TInstallComponentInput = z.infer<typeof installComponentSchema>;

/** `POST …/installed-components/:installId/remove` body. */
export const removeComponentSchema = z
	.object({
		reason: z.enum(INSTALL_REMOVAL_REASONS).describe('Why the part comes out; `damaged` puts the unit in `damaged`, the others back `in_stock`'),
		storageWarehouseId: z.uuid().nullable().optional().describe('Warehouse the part goes to, chosen by the technician; required unless `reason` is `damaged` (then optional: empty = the part is not kept)'),
		binId: z.uuid().nullable().optional().describe('Bin inside that warehouse'),
		notes: z.string().trim().max(2000).nullable().optional(),
	})
	.strict()
	.refine((body) => body.reason === 'damaged' || !!body.storageWarehouseId, {
		path: ['storageWarehouseId'],
		message: 'A storage warehouse is required unless the reason is damaged',
	});
export type TRemoveComponentInput = z.infer<typeof removeComponentSchema>;

/** Path of one install. */
export const installParamsSchema = z.object({
	id: z.uuid().describe('Product model id'),
	unitId: z.uuid().describe('Product unit id'),
	installId: z.uuid().describe('Install id (`product.installed_components`)'),
});

/** One install row as the product unit lists it. */
export const installedComponentSchema = z
	.object({
		id: docId('Install id'),
		productUnitId: docId('Product unit id'),
		componentUnitId: docId('Component unit id'),
		serialNumber: z.string().nullable().describe('Serial number of the component unit'),
		componentModel: z
			.object({
				id: docId('Component model id'),
				name: z.string(),
				imageUrl: z.string().nullable().describe('Short-lived cover URL'),
			})
			.nullable()
			.describe('The component model; `null` when the unit is no longer found'),
		installedAt: docTimestamp(),
		installedBy: z.string().nullable().describe('Name of the user who installed it'),
		removedAt: docTimestamp().nullable(),
		removedBy: z.string().nullable().describe('Name of the user who removed it'),
		removalReason: z.enum(INSTALL_REMOVAL_REASONS).nullable(),
		outOfComposition: z.boolean().describe('Installed outside the product composition (warning acknowledged)'),
		notes: z.string().nullable(),
	})
	.meta({ id: 'InstalledComponent' })
	.describe('A component unit installed in a product unit (current or removed)');
