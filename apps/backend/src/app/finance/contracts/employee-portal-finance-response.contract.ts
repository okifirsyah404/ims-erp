import { z } from 'zod';
import { TRAVEL_CATEGORIES, TRAVEL_LIMIT_UNITS } from '@drizzle/schemas/finance.schema';
import { docMoney, docTimestamp } from '@http/openapi-fields';

/**
 * Response bodies of the employee portal's finance routes that no other route
 * shares. Advances, settlements and claims reuse the schemas of
 * `employee-advance-response.contract.ts` and `expense-response.contract.ts`.
 */

/** `data` of `GET /finance/me/travel-limits`. */
export const travelLimitsViewSchema = z
	.object({
		mealAllowanceInTown: docMoney('Meal allowance for a day in town, in IDR minor units').nullable(),
		mealAllowanceOutOfTown: docMoney('Meal allowance for a day out of town, in IDR minor units').nullable(),
		limits: z
			.array(
				z.object({
					travelCategory: z.enum(TRAVEL_CATEGORIES),
					unit: z.enum(TRAVEL_LIMIT_UNITS).describe('What the limit applies to: one line, one day, or one night (accommodation only)'),
					limitAmount: docMoney('Limit in IDR minor units'),
				}),
			)
			.describe('At most one limit per travel category; a category without a limit is not capped'),
		updatedAt: docTimestamp('When the settings were last saved').nullable(),
	})
	.describe('The organization travel limits and meal allowances');
