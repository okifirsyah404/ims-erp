import { z } from 'zod';

/**
 * Listing of depreciation entries. Entries are written only by the monthly
 * run (`POST /finance/fixed-assets/depreciation-runs`, M06-14); there is no
 * manual entry.
 */
export const DEPRECIATION_SORT_FIELDS = [
	'periodYear',
	'periodMonth',
	'depreciationAmount',
	'closingBookValue',
	'createdAt',
] as const;

export const depreciationListQuerySchema = z.object({
	itemId: z.uuid().optional().describe('Only the entries of this inventory item'),
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	sort: z.enum(DEPRECIATION_SORT_FIELDS).default('createdAt').describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

export type TDepreciationListQuery = z.output<typeof depreciationListQuerySchema>;
