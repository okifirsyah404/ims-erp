import { z } from 'zod';
import { FISCAL_GROUPS } from '@drizzle/schemas/finance.schema';
import { docDate, docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the fixed asset routes (`/finance/fixed-assets`) and the
 * depreciation entries (`/finance/depreciations`) as `/docs` publishes them.
 *
 * @remarks
 * They describe what the services return (drizzle rows plus the item's
 * valuation, JSON-encoded: dates as ISO strings). The controllers check them
 * against the service return types with `AssertDoc<DocFits<.>>`. Nothing here
 * validates a response.
 */

const fiscalGroup = () => z.enum(FISCAL_GROUPS).describe('Fiscal depreciation group (UU PPh Pasal 11)');

/** `data` of the list, capitalize and fiscal-group routes: a capitalized asset with the item's valuation. */
export const fixedAssetViewSchema = z
	.object({
		id: docId('Asset book id'),
		organizationId: z.string().nullable(),
		itemId: docId('The inventory item (the physical unit) this book is for').nullable(),
		fiscalGroup: fiscalGroup().nullable().describe('Null until a fiscal group is set'),
		capitalizedOn: docDate('Date the asset was capitalized'),
		capitalizedAmount: docMoney('Acquisition cost posted on capitalization'),
		counterpartAccountId: docId('Account credited by the capitalization journal'),
		capitalizationEntryId: docId('The capitalization journal entry').nullable(),
		disposalEntryId: docId('The disposal journal entry, once disposed').nullable(),
		status: z.enum(['active', 'disposed']),
		createdBy: docUserId().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		itemCode: z.string().describe('Code of the inventory item'),
		itemName: z.string(),
		itemKind: z.string().describe('Item kind (vehicle, it, ...): selects the fixed-asset accounts'),
		acquisitionCost: docMoney('Acquisition cost on the item'),
		accumulatedDepreciation: docMoney('Depreciation booked so far'),
		bookValue: docMoney('Acquisition cost less accumulated depreciation'),
		usefulLifeMonths: z.number().nullable().describe('Useful life of the item; null when not set (the category default then applies in the run)'),
		depreciationMethod: docEnum(['straight_line', 'declining_balance', 'none']),
	})
	.meta({ id: 'FixedAssetBook' })
	.describe('A capitalized fixed asset: the finance book plus the valuation held on the inventory item');

/** One row of the fiscal report. */
const fiscalRowSchema = z.object({
	itemId: docId('The inventory item').nullable(),
	itemCode: z.string(),
	itemName: z.string(),
	fiscalGroup: fiscalGroup().nullable().describe('Null: no fiscal group set, so no fiscal figures'),
	capitalizedOn: docDate(),
	cost: docMoney('Capitalized amount'),
	fiscalMethod: z.enum(['straight_line', 'declining_balance']).nullable().describe('Method of the group; null without a fiscal group'),
	fiscalAccumulatedBefore: docMoney('Fiscal depreciation accumulated before the year').nullable(),
	fiscalDepreciation: docMoney('Fiscal depreciation of the year').nullable(),
	commercialDepreciation: docMoney('Commercial depreciation booked in the year'),
	difference: docMoney('Fiscal minus commercial: positive means fiscal is above commercial (negative fiscal correction)').nullable(),
});

/** `data` of `GET /finance/fixed-assets/fiscal-report`. */
export const fixedAssetFiscalReportSchema = z
	.object({
		year: z.number().int().describe('The tax year'),
		rows: fiscalRowSchema.array().describe('Every capitalized asset; a disposed one counts up to its disposal year'),
	})
	.describe('Fiscal against commercial depreciation for one tax year');

/** `data` of `POST /finance/fixed-assets/depreciation-runs`. */
export const depreciationRunResultSchema = z
	.object({
		depreciated: z.number().int().describe('Items depreciated by this run'),
		capitalized: z.number().int().describe('Register items this run capitalized because they had no book yet'),
		adopted: z.number().int().describe('Entries of the month that had no journal and now sit in the run journal'),
		skipped: z
			.array(
				z.object({
					itemId: docId(),
					itemCode: z.string(),
					itemName: z.string(),
					reason: z
						.enum(['no_useful_life', 'method_none', 'fully_depreciated', 'acquired_after_period'])
						.describe('Why the run left the item out'),
				}),
			)
			.describe('Register items left out, each with the reason (never silent)'),
		total: docMoney('Sum of the journal: depreciated plus adopted amounts'),
		journalEntryId: docId('The depreciation journal entry; null when nothing was depreciated or adopted').nullable(),
	})
	.describe('Outcome of one monthly depreciation run');

/** A row of `finance.asset_depreciations`: one asset's depreciation of one month. */
export const depreciationEntrySchema = z
	.object({
		id: docId('Depreciation entry id'),
		organizationId: z.string().nullable(),
		itemId: docId('The inventory item depreciated').nullable(),
		periodYear: z.number().int(),
		periodMonth: z.number().int().describe('1 to 12'),
		depreciationMethod: docEnum(['straight_line', 'declining_balance', 'none']),
		depreciationAmount: docMoney(),
		openingBookValue: docMoney(),
		closingBookValue: docMoney(),
		currencyCode: z.string().describe('Always `IDR`'),
		calculatedAt: docTimestamp('When the run calculated the entry').nullable(),
		journalEntryId: docId('The journal entry that posted the entry').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'DepreciationEntry' })
	.describe('The depreciation of one asset for one month');
