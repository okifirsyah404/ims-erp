import { z } from 'zod';
import { LEAD_ACTIVITY_TYPES, LEAD_CHANNELS, LEAD_SOURCES, LEAD_STATUSES } from '@drizzle/schemas/project.schema';
import { docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/** Response schemas of the lead pipeline (`/projects/leads`), published in `/docs`. */

/** A user shown by name. */
const personSchema = z.object({ userId: docUserId(), name: z.string() });

/** The customer a lead belongs to (resolved through the customer contract). */
const customerSchema = z.object({
	id: docId('Customer id'),
	code: z.string(),
	name: z.string(),
	customerType: z.string(),
	companyId: docId('Company id').nullable(),
	companyName: z.string().nullable(),
	email: z.string().nullable(),
	phone: z.string().nullable(),
});

/** One lead line with the product data resolved through the product contract. */
const itemSchema = z.object({
	id: docId('Lead item id'),
	leadId: docId('Lead id'),
	productId: docId('Product id').nullable(),
	itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036, backfilled from `productId`); null for a line without a catalog item'),
	itemId: z.string().nullable().describe('Catalog item id of `itemType` (same id as `productId` until the cut-over); null for a line without a catalog item'),
	productKind: z.string().describe('`product`, `component` or `material`'),
	quantity: z.string().describe('Decimal quantity as stored (numeric(18,3))'),
	unitPrice: docMoney('Optional display price in IDR minor units').nullable(),
	note: z.string().nullable(),
	sortOrder: z.number().int(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
	product: z
		.object({
			id: docId('Product id'),
			code: z.string(),
			sku: z.string(),
			name: z.string(),
			unitLabel: z.string(),
			productKind: z.string(),
		})
		.nullable()
		.describe('Product label, or null when the product was archived'),
});

const leadShape = {
	id: docId('Lead id'),
	customerId: docId('The customer this lead is for (`customer.customers` id)').nullable(),
	source: docEnum(LEAD_SOURCES, 'Where the lead came from'),
	status: docEnum(LEAD_STATUSES, 'Pipeline status; `won` = converted and closed'),
	needs: z.string().nullable().describe('What the lead needs'),
	estimatedValue: docMoney('Estimated deal value in IDR minor units').nullable(),
	currencyCode: z.string().describe('Always `IDR`'),
	ownerUserId: docUserId('Assigned salesperson').nullable(),
	nextFollowUpAt: docTimestamp('Planned next follow-up').nullable(),
	convertedAt: docTimestamp().nullable(),
	lostReason: z.string().nullable().describe('Why the lead was lost'),
	channel: docEnum(LEAD_CHANNELS, 'Website form that created the lead; null for leads entered by staff').nullable(),
	reference: z.string().nullable().describe('Public reference handed back to a website visitor'),
	submission: z.record(z.string(), z.unknown()).nullable().describe('The website form payload, as received (open-ended)'),
	idempotencyKey: z.string().nullable().describe('Idempotency key of the website submission'),
	createdBy: docUserId('User who created the lead').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the lead was archived').nullable(),
};

/** A lead as stored. */
export const leadRecordSchema = z.object(leadShape).meta({ id: 'LeadRecord' });

/** A lead with its assignee, customer and item labels. */
export const leadViewSchema = z
	.object({
		...leadShape,
		customer: customerSchema.nullable().describe('Customer label, or null when the customer is gone'),
		items: z.array(itemSchema).describe('Requested product, component or material lines'),
		assignee: personSchema.nullable().describe('The assigned salesperson'),
	})
	.meta({ id: 'LeadView' });

/** One follow-up activity. */
const activityShape = {
	id: docId('Activity id'),
	leadId: docId('Lead the activity belongs to'),
	activityType: docEnum(LEAD_ACTIVITY_TYPES),
	notes: z.string().describe('What was done or agreed'),
	occurredAt: docTimestamp('When the follow-up took place'),
	createdBy: docUserId('User who logged the activity').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
};

export const leadActivityRecordSchema = z.object(activityShape).meta({ id: 'LeadActivity' });

export const leadActivityViewSchema = z
	.object({ ...activityShape, author: personSchema.nullable().describe('The user who logged the activity') })
	.meta({ id: 'LeadActivityView' });

/** Attachment metadata: a link to a document-registry row. */
export const leadAttachmentSchema = z
	.object({
		id: docId('Attachment id'),
		leadId: docId('Lead the document was sent with'),
		documentId: docId('Document registry row').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
	})
	.meta({ id: 'LeadAttachment' });

/** One lead with its follow-ups and documents. */
export const leadDetailSchema = z.object({
	...leadShape,
	customer: customerSchema.nullable().describe('Customer label, or null when the customer is gone'),
	items: z.array(itemSchema).describe('Requested product, component or material lines'),
	assignee: personSchema.nullable().describe('The assigned salesperson'),
	activities: z.array(leadActivityViewSchema).describe('Follow-up log'),
	attachments: z.array(leadAttachmentSchema).describe('Documents sent with a website request'),
});

/** A short-lived download link. */
export const leadAttachmentUrlSchema = z.object({
	url: z.string().describe('Pre-signed download URL'),
	expiresIn: z.number().int().describe('Seconds the URL stays valid (300)'),
});
