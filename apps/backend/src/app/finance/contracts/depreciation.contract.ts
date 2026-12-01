import { z } from 'zod';

/**
 * Listing of depreciation entries. Entries are written only by the monthly
 * run (`POST /finance/fixed-assets/depreciation-runs`, M06-14); there is no
 * manual entry.
 */
export const depreciationListQuerySchema = z.object({
	itemId: z.uuid().optional(),
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type TDepreciationListQuery = z.output<typeof depreciationListQuerySchema>;
