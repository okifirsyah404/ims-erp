import { z } from 'zod';
import { LEAD_ACTIVITY_TYPES, LEAD_CHANNELS, LEAD_SOURCES, LEAD_STATUSES } from '@drizzle/schemas/project.schema';
import { docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/** Response schemas of the lead pipeline (`/projects/leads`), published in `/docs`. */

/** A user shown by name. */
const personSchema = z.object({ userId: docUserId(), name: z.string() });

const leadShape = {
	id: docId('Lead id'),
	name: z.string().describe('Contact name'),
	companyName: z.string().nullable().describe('Company the contact works for'),
	companyId: docId('Customer company (`customer.companies` id)').nullable(),
	email: z.string().nullable(),
	phone: z.string().nullable(),
	whatsapp: z.string().nullable(),
	source: docEnum(LEAD_SOURCES, 'Where the lead came from'),
	status: docEnum(LEAD_STATUSES, 'Pipeline status; `won` = converted into a customer and closed'),
	needs: z.string().nullable().describe('What the lead needs'),
	estimatedValue: docMoney('Estimated deal value in IDR minor units').nullable(),
	currencyCode: z.string().describe('Always `IDR`'),
	ownerUserId: docUserId('Assigned salesperson').nullable(),
	nextFollowUpAt: docTimestamp('Planned next follow-up').nullable(),
	customerId: docId('Customer the lead was converted into (`customer.customers` id)').nullable(),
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

/** A lead with the name of its assignee. */
export const leadViewSchema = z
	.object({ ...leadShape, assignee: personSchema.nullable().describe('The assigned salesperson') })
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

/** Attachment metadata (the storage key never leaves the server). */
export const leadAttachmentSchema = z
	.object({
		id: docId('Attachment id'),
		leadId: docId('Lead the file was sent with'),
		fileName: z.string(),
		contentType: z.string(),
		sizeBytes: z.number().int(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
	})
	.meta({ id: 'LeadAttachment' });

/** One lead with its follow-ups and files. */
export const leadDetailSchema = z.object({
	...leadShape,
	assignee: personSchema.nullable().describe('The assigned salesperson'),
	activities: z.array(leadActivityViewSchema).describe('Follow-up log'),
	attachments: z.array(leadAttachmentSchema).describe('Files sent with a website request'),
});

/** A short-lived download link. */
export const leadAttachmentUrlSchema = z.object({
	url: z.string().describe('Pre-signed download URL'),
	expiresIn: z.number().int().describe('Seconds the URL stays valid (300)'),
});
