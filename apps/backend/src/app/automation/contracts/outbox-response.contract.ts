import { z } from 'zod';
import { OUTBOX_STATUSES } from '@drizzle/schemas/automation.schema';
import { docEnum, docId, docTimestamp } from '@http/openapi-fields';
import { OUTBOX_TOPICS } from './outbox.contract';

/** One ERP event queued for n8n, with the log of its delivery attempts. */
export const outboxEventSchema = z
	.object({
		id: docId('Event id; sent to n8n as `X-Erp-Event-Id`, which it dedupes on'),
		organizationId: z.string().nullable().describe('Organization of a tenant-scoped event; null for company-wide events (all of them today)'),
		topic: docEnum(OUTBOX_TOPICS, 'Event type, sent to n8n as `X-Erp-Event-Type`'),
		aggregateType: z.string().nullable().describe('Kind of record the event is about (e.g. `lead`)'),
		aggregateId: z.string().nullable().describe('Id of the record the event is about'),
		payload: z
			.record(z.string(), z.unknown())
			.describe('The `data` sent to n8n, exactly as stored; its keys differ per topic and may hold customer contact data'),
		status: z.enum(OUTBOX_STATUSES).describe('`pending`: not delivered yet (queued, or no webhook configured); `published`: n8n accepted it (2xx); `failed`: the last attempt failed'),
		attempts: z.number().int().describe('Delivery attempts made, manual ones included'),
		lastAttemptAt: docTimestamp('When the last delivery was tried; null before the first attempt').nullable(),
		publishedAt: docTimestamp('When n8n accepted it; null until then').nullable(),
		responseStatus: z.number().int().nullable().describe('HTTP status n8n answered with on the last attempt; null when it was not reached or not tried'),
		errorMessage: z.string().nullable().describe('Why the last attempt did not publish (n8n response text or reason, at most 500 characters); null otherwise'),
		dedupeKey: z.string().nullable().describe('Key of a once-per-fact event (a repeat publish with the same key is skipped); null otherwise'),
		createdAt: docTimestamp('When the event was recorded; sent to n8n as `occurredAt`'),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Soft-delete time; always null on the events the API returns').nullable(),
	})
	.meta({ id: 'OutboxEvent' });

/** `data` of the outbox summary. */
export const outboxSummarySchema = z.object({
	counts: z.record(z.string(), z.number().int()).describe('Number of events per status (`pending`, `published`, `failed`); a status with no events is absent'),
	configured: z.boolean().describe('Both the n8n webhook URL and its signing secret are set in server config'),
});
