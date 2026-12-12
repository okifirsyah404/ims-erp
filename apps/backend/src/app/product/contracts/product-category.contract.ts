import { WEBSITE_CATEGORY_ICONS } from '@ims-erp/common';
import { z } from 'zod';

/**
 * Request schemas for the item category endpoints (`/item-categories`).
 *
 * @remarks
 * Categories are one level and company-wide (ADR-0011). `slug` matches the
 * public website's category slug, so it is lower-case kebab.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

/** List filter: inactive categories are hidden unless asked for. */
export const productCategoryListQuerySchema = z.object({
	includeInactive: z
		.union([z.boolean(), z.enum(['true', 'false'])])
		.transform((value) => value === true || value === 'true')
		.optional()
		.describe('`true` also lists inactive categories'),
});

export const createProductCategorySchema = z
	.object({
		slug: z
			.string()
			.trim()
			.toLowerCase()
			.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
			.max(64)
			.describe('Lower-case kebab slug, unique among live categories; the public website links to it, so it is fixed after creation'),
		name: z.string().trim().min(1).max(120).describe('Category name'),
		shortName: optionalText(60).describe('Short name for narrow screens; empty becomes `null`'),
		sortOrder: z.coerce.number().int().min(0).max(9999).default(0).describe('Position in pickers (ascending)'),
		description: optionalText(2000).describe('Free-text description; empty becomes `null`'),
		icon: z
			.enum(WEBSITE_CATEGORY_ICONS)
			.nullish()
			.transform((value) => value ?? null)
			.describe('ERP-0333 (WP-3): icon of the website category card (fixed list); empty becomes `null`'),
		isActive: z.boolean().default(true).describe('Offered for new products'),
	})
	.strict();

export const updateProductCategorySchema = createProductCategorySchema
	.omit({ slug: true })
	.partial()
	.strict();

export type TProductCategoryCreateInput = z.output<typeof createProductCategorySchema>;
export type TProductCategoryUpdateInput = z.output<typeof updateProductCategorySchema>;
