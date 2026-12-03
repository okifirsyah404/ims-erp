import { z } from 'zod';
import { docId, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response body of the purchase term template routes as `/docs` publishes it.
 *
 * @remarks
 * It describes what the service returns (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controller checks it against the service's return type
 * with `AssertDoc<DocFits<…>>`. Nothing here validates a response.
 */

/** `data` of every template route except delete: a row of `procurement.purchase_term_templates`. */
export const purchaseTermTemplateViewSchema = z
	.object({
		id: docId('Template id'),
		name: z.string(),
		paymentTerms: z.string().nullable(),
		terms: z.string().nullable().describe('One term per line; may hold `{{placeholders}}`'),
		notes: z.string().nullable(),
		isDefault: z.boolean().describe('The template that prefills a new purchase order; at most one'),
		createdBy: docUserId().nullable(),
		updatedBy: docUserId().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.describe('A purchase term template')
	.meta({ id: 'ProcurementPurchaseTermTemplate' });
