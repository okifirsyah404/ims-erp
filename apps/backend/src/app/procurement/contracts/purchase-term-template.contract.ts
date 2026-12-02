import { z } from 'zod';

/**
 * Purchase term templates (ERP-0165): reusable payment terms, purchase terms
 * and notes that prefill a purchase order. The text may hold
 * `{{placeholders}}` (`@ims-erp/common` `PO_PLACEHOLDERS`).
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

/** Limits match the purchase order fields the template fills. */
export const purchaseTermTemplateBodySchema = z.object({
	name: z.string().trim().min(1).max(100).describe('Template name'),
	paymentTerms: optionalText(500).describe('Payment terms line copied into a new order'),
	terms: optionalText(8000).describe('One term per line; known `{{placeholders}}` only'),
	notes: optionalText(4000).describe('Notes copied into a new order; known `{{placeholders}}` only'),
	isDefault: z.boolean().optional().default(false).describe('Make this the template that prefills new orders; the previous default stops being one'),
});

export const purchaseTermTemplateParamsSchema = z.object({ id: z.uuid().describe('Template id') });

export type TPurchaseTermTemplateBody = z.output<typeof purchaseTermTemplateBodySchema>;
