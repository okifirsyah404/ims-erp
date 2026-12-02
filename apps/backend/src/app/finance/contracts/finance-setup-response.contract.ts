import { z } from 'zod';
import { TRAVEL_CATEGORIES, TRAVEL_LIMIT_UNITS } from '@drizzle/schemas/finance.schema';
import { docEnum, docId, docMoney, docTimestamp } from '@http/openapi-fields';

/**
 * Response bodies of the finance set-up routes (`/finance/cost-centers`,
 * `/finance/posting-rules`, `/finance/travel-settings`) as `/docs` publishes
 * them.
 *
 * @remarks
 * They describe what the services return (drizzle rows, JSON-encoded: dates as
 * ISO strings). The controller checks them against the service return types
 * with `AssertDoc<DocFits<.>>`. Nothing here validates a response.
 */

/** A row of `finance.cost_centers`: every cost-centre route returns it. */
export const costCenterViewSchema = z
	.object({
		id: docId('Cost centre id'),
		organizationId: z.string().nullable().describe('Owning organization; null for a company-wide row'),
		code: z.string().describe('Unique per organization and immutable'),
		name: z.string(),
		parentCostCenterId: docId('Parent cost centre (the hierarchy); null at the top').nullable(),
		isActive: z.boolean().describe('false once archived; journal lines keep the reference'),
		description: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'FinanceSetupCostCenter' })
	.describe('A cost centre');

/** A row of `finance.posting_rules`: every posting-rule route returns it. */
export const postingRuleViewSchema = z
	.object({
		id: docId('Posting rule id'),
		organizationId: z.string().nullable(),
		eventType: z.string().describe('Business event the rule applies to, or `*` for every event'),
		role: z.string().describe('Account role the rule resolves (`receivable`, `fixed_asset`, ...)'),
		discriminatorType: docEnum(
			['', 'product_category', 'tax', 'cash_bank_account', 'expense_category', 'asset_category', 'cost_category', 'payment_method', 'item_kind'],
			'What the rule is refined on; empty string for none',
		),
		discriminatorValue: z.string().describe('Value of the discriminator; empty string for none (type and value are both set or both empty)'),
		accountId: docId('Chart-of-account the role resolves to'),
		isActive: z.boolean(),
		description: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable().describe('Set once the rule is archived'),
	})
	.meta({ id: 'FinanceSetupPostingRule' })
	.describe('An account determination rule: (event, role, optional discriminator) resolves to an account');

/** `data` of the travel settings routes. */
export const travelSettingsViewSchema = z
	.object({
		mealAllowanceInTown: docMoney('Daily meal allowance in town').nullable(),
		mealAllowanceOutOfTown: docMoney('Daily meal allowance out of town').nullable(),
		limits: z
			.array(
				z.object({
					travelCategory: z.enum(TRAVEL_CATEGORIES),
					unit: z.enum(TRAVEL_LIMIT_UNITS).describe('What the limit is per (`per_night` only for accommodation)'),
					limitAmount: docMoney(),
				}),
			)
			.describe('At most one limit per travel category; a category without one has no limit'),
		updatedAt: docTimestamp().nullable().describe('Null until the settings were first saved'),
	})
	.describe('The travel settings: meal allowances and limits per category');
