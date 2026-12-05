import { z } from 'zod';
import {
	ITEM_STATUSES,
	ITEM_KINDS,
	DEPRECIATION_METHODS,
} from '@drizzle/schemas/inventory.schema';

/** Shared `:id` param. */
export const itemIdParamSchema = z.object({ id: z.string().uuid().describe('Id of the asset or category') });

export const itemCategoryCreateSchema = z.object({
	organizationId: z.string().optional().describe('Ignored: the organization is the one of the session'),
	code: z.string().min(1).max(32).describe('Category code, unique per organization (max 32 characters)'),
	name: z.string().min(1).describe('Category name'),
	parentCategoryId: z.string().uuid().nullish().describe('Parent category; the tree is at most 3 levels deep'),
	itemKind: z.enum(ITEM_KINDS).default('equipment').describe('Kind of asset the category holds'),
	defaultUsefulLifeMonths: z.number().int().positive().nullish().describe('Useful life the depreciation run uses for its assets'),
	defaultDepreciationMethod: z.enum(DEPRECIATION_METHODS).default('straight_line').describe('Depreciation method the run uses for its assets'),
	isActive: z.boolean().default(true).describe('Inactive categories stay on existing assets'),
});

export const itemCategoryUpdateSchema = z
	.object({
		name: z.string().min(1).optional().describe('Category name'),
		parentCategoryId: z.string().uuid().nullable().optional().describe('New parent category, or null for a top-level category'),
		itemKind: z.enum(ITEM_KINDS).optional().describe('Kind of asset the category holds'),
		defaultUsefulLifeMonths: z.number().int().positive().nullable().optional().describe('Useful life the depreciation run uses for its assets'),
		defaultDepreciationMethod: z.enum(DEPRECIATION_METHODS).optional().describe('Depreciation method the run uses for its assets'),
		isActive: z.boolean().optional().describe('Inactive categories stay on existing assets'),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: 'At least one field is required',
	});

export const itemCategoryListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1).describe('1-based page number'),
	limit: z.coerce.number().int().positive().max(100).default(20).describe('Rows per page (max 100)'),
	search: z.string().optional().describe('Case-insensitive match on code or name'),
	itemKind: z.string().optional().describe('Only categories of this asset kind'),
	includeArchived: z
		.enum(['true', 'false'])
		.default('false')
		.transform((value) => value === 'true')
		.describe('`true` also lists archived categories'),
	sort: z
		.enum(['code', 'name', 'itemKind', 'isActive', 'createdAt'])
		.default('createdAt')
		.describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

export const createItemSchema = z.object({
	name: z.string().min(1).describe('Asset name'),
	description: z.string().nullish(),
	itemCategoryId: z.string().uuid().nullish().describe('Category of the asset'),
	itemKind: z.enum(ITEM_KINDS).default('equipment').describe('Kind of asset'),
	serialNumber: z.string().nullish().describe('Manufacturer serial number; unique per organization among live assets'),
	barcode: z.string().nullish(),
	acquisitionDate: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.nullish()
		.describe('Acquisition date, `YYYY-MM-DD`'),
	acquisitionCost: z.number().int().min(0).default(0).describe('Cost when acquired, in IDR minor units; the book value starts here'),
	salvageValue: z.number().int().min(0).default(0).describe('Expected value at the end of its useful life, in IDR minor units'),
	currencyCode: z.string().length(3).default('IDR').describe('Always `IDR`'),
	usefulLifeMonths: z.number().int().positive().nullish().describe('Useful life in months; falls back to the category default in the depreciation run'),
	depreciationMethod: z.enum(DEPRECIATION_METHODS).default('straight_line'),
	depreciationStartedOn: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.nullish()
		.describe('Date the depreciation starts, `YYYY-MM-DD`'),
	condition: z.enum(['new', 'good', 'fair', 'poor', 'damaged']).default('good').describe('Current physical condition'),
	locationDescription: z.string().nullish().describe('Free-text location'),
	custodianEmployeeId: z.string().uuid().nullish().describe('Employee in charge'),
	supplierCompanyId: z.string().uuid().nullish().describe('Supplier it was bought from'),
	purchaseOrderId: z.string().uuid().nullish().describe('Purchase order it was bought on'),
	documentId: z.string().uuid().nullish().describe('Related document'),
});

export const updateItemSchema = z
	.object({
		name: z.string().min(1).optional().describe('Asset name'),
		description: z.string().nullable().optional(),
		itemCategoryId: z.string().uuid().nullable().optional().describe('Category of the asset'),
		serialNumber: z.string().nullable().optional().describe('Manufacturer serial number; unique per organization among live assets'),
		barcode: z.string().nullable().optional(),
		acquisitionDate: z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}$/)
			.nullable()
			.optional()
			.describe('Acquisition date, `YYYY-MM-DD`'),
		acquisitionCost: z.number().int().min(0).optional().describe('Cost when acquired, in IDR minor units'),
		salvageValue: z.number().int().min(0).optional().describe('Expected value at the end of its useful life, in IDR minor units'),
		currencyCode: z.string().length(3).optional().describe('Always `IDR`'),
		usefulLifeMonths: z.number().int().positive().nullable().optional().describe('Useful life in months'),
		depreciationMethod: z.enum(DEPRECIATION_METHODS).optional(),
		depreciationStartedOn: z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}$/)
			.nullable()
			.optional()
			.describe('Date the depreciation starts, `YYYY-MM-DD`'),
		locationDescription: z.string().nullable().optional().describe('Free-text location'),
		custodianEmployeeId: z.string().uuid().nullable().optional().describe('Employee in charge'),
		supplierCompanyId: z.string().uuid().nullable().optional().describe('Supplier it was bought from'),
		purchaseOrderId: z.string().uuid().nullable().optional().describe('Purchase order it was bought on'),
		documentId: z.string().uuid().nullable().optional().describe('Related document'),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: 'At least one field is required',
	});

export const itemListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1).describe('1-based page number'),
	limit: z.coerce.number().int().positive().max(100).default(20).describe('Rows per page (max 100)'),
	search: z.string().optional().describe('Case-insensitive match on code, name or serial number'),
	status: z.enum(ITEM_STATUSES).optional().describe('Only assets in this status'),
	itemKind: z.string().optional().describe('Only assets of this kind'),
	itemCategoryId: z.string().uuid().optional().describe('Only assets of this category'),
	includeArchived: z
		.enum(['true', 'false'])
		.default('false')
		.transform((value) => value === 'true')
		.describe('`true` also lists archived assets'),
	sort: z
		.enum(['code', 'name', 'itemKind', 'status', 'acquisitionDate', 'acquisitionCost', 'bookValue', 'condition', 'createdAt'])
		.default('createdAt')
		.describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

export const itemDeactivateSchema = z.object({
	reason: z.string().min(1).max(500).describe('Why the asset is parked (max 500 characters)'),
});

export type TItemCreateInput = z.infer<typeof createItemSchema>;
export type TItemUpdateInput = z.infer<typeof updateItemSchema>;
export type TItemListQuery = z.infer<typeof itemListQuerySchema>;
export type TItemCategoryCreateInput = z.infer<typeof itemCategoryCreateSchema>;
export type TItemCategoryUpdateInput = z.infer<typeof itemCategoryUpdateSchema>;
export type TItemCategoryListQuery = z.infer<typeof itemCategoryListQuerySchema>;
