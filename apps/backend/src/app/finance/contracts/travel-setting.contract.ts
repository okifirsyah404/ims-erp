import {
	TRAVEL_CATEGORIES,
	TRAVEL_LIMIT_UNITS,
	TRAVEL_TRANSPORT_KINDS,
	type TTravelLimitSelect,
	type TTravelSettingSelect,
	type TravelCategory,
	type TravelLimitUnit,
	type TravelTransportKind,
} from '@drizzle/schemas/finance.schema';
import type { TTx } from '@drizzle/types';
import { z } from 'zod';

const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const optionalMoney = money.nullish().transform((v) => v ?? null);

/**
 * Settings -> Travel (M09-19, BP-2/BP-4): the two meal allowances and at
 * most one limit per travel category. The set of limits replaces the saved
 * one; a category left out has no limit.
 */
export const travelSettingsUpdateSchema = z
	.object({
		mealAllowanceInTown: optionalMoney,
		mealAllowanceOutOfTown: optionalMoney,
		limits: z
			.array(
				z.object({
					travelCategory: z.enum(TRAVEL_CATEGORIES),
					unit: z.enum(TRAVEL_LIMIT_UNITS),
					limitAmount: money.positive(),
				}),
			)
			.max(TRAVEL_CATEGORIES.length),
	})
	.superRefine((body, ctx) => {
		const seen = new Set<string>();
		body.limits.forEach((limit, index) => {
			if (seen.has(limit.travelCategory)) {
				ctx.addIssue({ code: 'custom', path: ['limits', index, 'travelCategory'], message: 'One limit per category' });
			}
			seen.add(limit.travelCategory);
			if (limit.unit === 'per_night' && limit.travelCategory !== 'accommodation') {
				ctx.addIssue({ code: 'custom', path: ['limits', index, 'unit'], message: 'Per night is only for accommodation' });
			}
		});
	});
export type TTravelSettingsUpdate = z.output<typeof travelSettingsUpdateSchema>;

/**
 * One travel line from the employee portal (M09-19, BP-3/BP-5). The
 * receipt comes as a separate multipart file; the account, the limit check
 * and the project are server facts.
 */
export const travelLineSchema = z
	.object({
		expenseDate: z.iso.date(),
		travelCategory: z.enum(TRAVEL_CATEGORIES),
		transportKind: z.enum(TRAVEL_TRANSPORT_KINDS).nullish().transform((v) => v ?? null),
		nights: z.number().int().min(1).max(60).nullish().transform((v) => v ?? null),
		description: z.string().trim().min(1).max(300),
		amount: money.positive(),
		overLimitReason: z.string().trim().max(500).nullish().transform((v) => (v ? v : null)),
	})
	.superRefine((line, ctx) => {
		if (line.transportKind && line.travelCategory !== 'transport') {
			ctx.addIssue({ code: 'custom', path: ['transportKind'], message: 'A transport detail is only for a transport line' });
		}
		if (line.travelCategory === 'accommodation' && !line.nights) {
			ctx.addIssue({ code: 'custom', path: ['nights'], message: 'An accommodation line needs the number of nights' });
		}
		if (line.travelCategory !== 'accommodation' && line.nights) {
			ctx.addIssue({ code: 'custom', path: ['nights'], message: 'Nights are only for an accommodation line' });
		}
	});
export type TTravelLineInput = z.output<typeof travelLineSchema>;

/** A settlement of the caller's disbursed advance (`projectId` only when the advance has none). */
export const ownSettlementSchema = z.object({
	projectId: z.uuid().nullish().transform((v) => v ?? null),
	notes: z.string().trim().max(1000).nullish().transform((v) => v ?? null),
	items: z.array(travelLineSchema).min(1).max(50),
});
export type TOwnSettlementInput = z.output<typeof ownSettlementSchema>;

/** A travel reimbursement the caller paid themself (BP-1 b); the project is required. */
export const ownClaimSchema = z.object({
	projectId: z.uuid(),
	notes: z.string().trim().max(1000).nullish().transform((v) => v ?? null),
	items: z.array(travelLineSchema).min(1).max(50),
});
export type TOwnClaimInput = z.output<typeof ownClaimSchema>;

export const ownDocumentListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type TOwnDocumentListQuery = z.output<typeof ownDocumentListQuerySchema>;

/** The settings as screens read them. */
export type TTravelSettingsView = {
	mealAllowanceInTown: number | null;
	mealAllowanceOutOfTown: number | null;
	limits: Array<{ travelCategory: TravelCategory; unit: TravelLimitUnit; limitAmount: number }>;
	updatedAt: Date | null;
};

/**
 * A travel line ready to insert under a settlement or claim: the travel
 * fields, the resolved expense account code and the stored receipt.
 */
export type TPreparedTravelLine = {
	expenseDate: string;
	categoryCode: string;
	description: string;
	amount: number;
	taxAmount: number;
	travelCategory: TravelCategory;
	transportKind: TravelTransportKind | null;
	nights: number | null;
	isOverLimit: boolean;
	limitAmount: number | null;
	overLimitReason: string | null;
	receiptStorageKey: string | null;
	receiptFileName: string | null;
	receiptContentType: string | null;
};

/** Persistence port of `finance.travel_settings` and `finance.travel_limits` (M09-19). */
export interface ITravelSettingRepository {
	findSettings(organizationId: string, tx?: TTx): Promise<TTravelSettingSelect | null>;
	/** Updates the live row, or inserts it when there is none. */
	saveSettings(
		organizationId: string,
		values: { mealAllowanceInTown: number | null; mealAllowanceOutOfTown: number | null; updatedBy: string },
		tx?: TTx,
	): Promise<TTravelSettingSelect>;
	listLimits(organizationId: string, tx?: TTx): Promise<TTravelLimitSelect[]>;
	insertLimit(
		row: { organizationId: string; travelCategory: TravelCategory; unit: TravelLimitUnit; limitAmount: number; updatedBy: string },
		tx?: TTx,
	): Promise<void>;
	updateLimit(id: string, patch: { unit: TravelLimitUnit; limitAmount: number; updatedBy: string }, tx?: TTx): Promise<void>;
	/** Soft-deletes a live limit. */
	removeLimit(id: string, updatedBy: string, tx?: TTx): Promise<void>;
}
