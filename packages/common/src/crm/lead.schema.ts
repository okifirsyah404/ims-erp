/**
 * Lead (Prospek) input schema shared by the backend contract and the web
 * form (P7-6 TF-A, form FU1; customer-first since DB-4).
 *
 * @remarks
 * One rule set, two callers: `apps/backend/src/app/project/contracts/
 * lead.contract.ts` validates requests with it and the web lead dialog
 * validates the same payload before sending it. A lead is a deal for an
 * existing customer; identity and contact data live on the customer.
 *
 * Timestamps are unix milliseconds; money is integer IDR minor units
 * (ADR-0002).
 */
import { z } from 'zod';

import { formRule } from '../forms/form-error.js';

/** Lead sources; mirrors `LEAD_SOURCES` in the backend Drizzle schema. */
export const LEAD_SOURCE_VALUES = [
	'website',
	'whatsapp',
	'instagram',
	'phone',
	'referral',
	'walk_in',
	'other',
] as const;

/** Product kinds a lead line may reference; mirrors `product.products.product_kind`. */
export const LEAD_ITEM_KINDS = ['product', 'component', 'material'] as const;

/** Grace for "not in the past": a time picked this minute is still valid. */
const FOLLOW_UP_GRACE_MS = 60_000;

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

const timestamp = z.number().int().positive();

/** One requested line: a product, component or material with its quantity. */
export const leadItemSchema = z
	.object({
		productId: z.uuid(),
		/** Snapshot from the product; checked again on the server. */
		productKind: z.enum(LEAD_ITEM_KINDS),
		quantity: z.number().positive().max(999_999_999.999),
		/** Optional display price; integer IDR minor units. */
		unitPrice: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullish(),
		note: optionalText(500),
	})
	.strict();

/** Field rules of a lead (FU1). */
export const leadFields = {
	customerId: z.uuid(),
	source: z.enum(LEAD_SOURCE_VALUES),
	needs: optionalText(2000),
	/** Integer IDR minor units (ADR-0002). */
	estimatedValue: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullish(),
	nextFollowUpAt: timestamp.nullish(),
};

/** The follow-up, when given, is not in the past (FU1 [27/11]). */
const followUpNotPast = (value: { nextFollowUpAt?: number | null } | null | undefined) =>
	typeof value?.nextFollowUpAt !== 'number' ||
	value.nextFollowUpAt >= Date.now() - FOLLOW_UP_GRACE_MS;

/** `POST /projects/leads`: the lead fields plus its item lines. */
export const createLeadSchema = z
	.object({
		...leadFields,
		/** Honoured only for callers with `lead:assign`; ignored otherwise. */
		assignedTo: z.string().min(1).nullish(),
		items: z.array(leadItemSchema).max(200).default([]),
	})
	.strict()
	.refine(followUpNotPast, formRule('notPast', ['nextFollowUpAt']));

/** `PATCH /projects/leads/:id`: any subset of the lead fields; `items` replaces the lines. */
export const updateLeadSchema = z
	.object({ ...leadFields, items: z.array(leadItemSchema).max(200) })
	.partial()
	.strict();

export type TLeadItemInput = z.output<typeof leadItemSchema>;
export type TLeadFormInput = z.input<typeof createLeadSchema>;
export type TCreateLeadInput = z.output<typeof createLeadSchema>;
export type TUpdateLeadInput = z.output<typeof updateLeadSchema>;
