import { FISCAL_GROUPS, type TFixedAssetBookSelect, type fixedAssetBooks } from '@drizzle/schemas/finance.schema';
import type { TTx } from '@drizzle/types';
import { z } from 'zod';

export const capitalizeSchema = z.object({
	capitalizedOn: z.iso.date().describe('Date of the capitalization journal, `YYYY-MM-DD`'),
	counterpartAccountId: z.uuid().describe('Postable, active account credited (for example a payable or cash account)'),
	fiscalGroup: z
		.enum(FISCAL_GROUPS)
		.nullish()
		.transform((v) => v ?? null)
		.describe('Fiscal depreciation group (UU PPh Pasal 11); optional, can be set later'),
});

export const fiscalGroupSchema = z.object({
	fiscalGroup: z.enum(FISCAL_GROUPS).nullable().describe('The fiscal group, or null to clear it'),
});

export const depreciationRunSchema = z.object({
	year: z.number().int().min(2000).max(2100).describe('Year of the period to depreciate'),
	month: z.number().int().min(1).max(12).describe('Month of the period to depreciate, 1 to 12'),
});

/** Path parameter of the per-asset routes: the inventory item the book belongs to. */
export const fixedAssetItemParamSchema = z.object({ itemId: z.uuid().describe('Id of the inventory item (the asset)') });

/** Query of the fiscal report. */
export const fixedAssetFiscalReportQuerySchema = z.object({
	year: z.coerce.number().int().min(2000).max(2100).describe('Tax year, 2000 to 2100'),
});

/** Persistence port of `finance.fixed_asset_books` (ERP-0145). */
export interface IFixedAssetBookRepository {
	list(organizationId: string, tx?: TTx): Promise<TFixedAssetBookSelect[]>;
	findByItem(organizationId: string, itemId: string, tx?: TTx): Promise<TFixedAssetBookSelect | null>;
	insert(row: Omit<typeof fixedAssetBooks.$inferInsert, 'createdAt' | 'updatedAt'>, tx?: TTx): Promise<TFixedAssetBookSelect>;
	update(organizationId: string, id: string, patch: Partial<TFixedAssetBookSelect>, tx?: TTx): Promise<TFixedAssetBookSelect | null>;
}
