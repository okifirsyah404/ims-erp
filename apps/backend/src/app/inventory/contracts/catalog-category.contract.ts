import { z } from 'zod';
import { docId, docTimestamp } from '@http/openapi-fields';
import { booleanQuerySchema } from './pagination.contract';

/**
 * Request and response schemas of the component and material categories
 * (`/inventory/component-categories`, `/inventory/material-categories`,
 * BE-9-3).
 *
 * @remarks
 * One level, company-wide, unique name among live rows, no slug: only product
 * categories appear on the website (DB-8-3).
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

/** List query: paginated, searchable by name, filterable on `isActive`, sortable. */
export const catalogCategoryListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, starting at 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page (1-100)'),
	search: z.string().trim().min(1).optional().describe('Case-insensitive partial match on the name'),
	isActive: booleanQuerySchema.optional().describe('`true` only active, `false` only inactive; omitted = both'),
	sortBy: z.enum(['sortOrder', 'name', 'createdAt']).optional().describe('Sort column (default `sortOrder`, then name)'),
	sortDir: z.enum(['asc', 'desc']).optional().describe('Sort direction (default `asc`)'),
});
export type TCatalogCategoryListQuery = z.infer<typeof catalogCategoryListQuerySchema>;

export const createCatalogCategorySchema = z
	.object({
		name: z.string().trim().min(1).max(120).describe('Category name, unique among the live categories of this catalog'),
		shortName: optionalText(60).describe('Short name for narrow screens; empty becomes `null`'),
		sortOrder: z.coerce.number().int().min(0).max(9999).default(0).describe('Position in pickers (ascending)'),
		description: optionalText(2000).describe('Free-text description; empty becomes `null`'),
		isActive: z.boolean().default(true).describe('Offered for new catalog items'),
	})
	.strict();

export const updateCatalogCategorySchema = createCatalogCategorySchema.partial().strict();

export type TCatalogCategoryCreateInput = z.output<typeof createCatalogCategorySchema>;
export type TCatalogCategoryUpdateInput = z.output<typeof updateCatalogCategorySchema>;

/** One row of `inventory.component_categories` or `inventory.material_categories`. */
export const catalogCategorySchema = z
	.object({
		id: docId('Category id'),
		name: z.string(),
		shortName: z.string().nullable(),
		sortOrder: z.number().describe('Position in pickers (ascending)'),
		description: z.string().nullable(),
		isActive: z.boolean().describe('Offered for new catalog items'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the category is archived').nullable(),
	})
	.meta({ id: 'InventoryCatalogCategory' })
	.describe('A component or material category (one level, company-wide)');
