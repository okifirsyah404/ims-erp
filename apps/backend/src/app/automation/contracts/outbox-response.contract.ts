import { z } from 'zod';
import { OUTBOX_STATUSES } from '@drizzle/schemas/automation.schema';
import { docEnum, docId, docTimestamp } from '@http/openapi-fields';
import { OUTBOX_TOPICS } from './outbox.contract';

/** One recorded business event. */
export const outboxEventSchema = z
	.object({
		id: docId('Event id'),
		organizationId: z.string().nullable().describe('Organization of a tenant-scoped event; null for company-wide events (all of them today)'),
		topic: docEnum(OUTBOX_TOPICS, 'Event type'),
		aggregateType: z.string().nullable().describe('Kind of record the event is about (e.g. `lead`)'),
		aggregateId: z.string().nullable().describe('Id of the record the event is about'),
		payload: z
			.record(z.string(), z.unknown())
			.describe('The event data, exactly as stored; its keys differ per topic and may hold customer contact data'),
		status: z.enum(OUTBOX_STATUSES).describe('Delivery state kept from the removed n8n receiver; new events stay `pending` until webhooks replace it (BE-5-2)'),
		attempts: z.number().int().describe('Delivery attempts made, manual ones included'),
		lastAttemptAt: docTimestamp('When the last delivery was tried; null before the first attempt').nullable(),
		publishedAt: docTimestamp('When the removed n8n receiver accepted it; null otherwise').nullable(),
		responseStatus: z.number().int().nullable().describe('HTTP status of the last delivery attempt; null when not tried'),
		errorMessage: z.string().nullable().describe('Why the last attempt did not publish (at most 500 characters); null otherwise'),
		dedupeKey: z.string().nullable().describe('Key of a once-per-fact event (a repeat publish with the same key is skipped); null otherwise'),
		createdAt: docTimestamp('When the event was recorded'),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Soft-delete time; always null on the events the API returns').nullable(),
	})
	.meta({ id: 'OutboxEvent' });

/** `data` of the outbox summary. */
export const outboxSummarySchema = z.object({
	counts: z.record(z.string(), z.number().int()).describe('Number of events per status (`pending`, `published`, `failed`); a status with no events is absent'),
});
