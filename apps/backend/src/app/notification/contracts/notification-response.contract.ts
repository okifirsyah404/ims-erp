import { z } from 'zod';
import { docId, docTimestamp } from '@http/openapi-fields';

/** Channels a notification row can carry (only `in_app` is produced today). */
export const NOTIFICATION_CHANNEL_VALUES = ['email', 'whatsapp', 'in_app', 'webhook'] as const;

/** Delivery states of a row (only `sent` and `read` are produced today). */
export const NOTIFICATION_STATUS_VALUES = [
	'queued',
	'sending',
	'sent',
	'delivered',
	'read',
	'failed',
	'cancelled',
] as const;

/** One inbox notification of the caller (`data` of the list and of mark-read). */
export const notificationRecordSchema = z
	.object({
		id: docId('Notification id'),
		templateCode: z.string().describe('Template code, `<module>.<event>` (e.g. `sales.invoice_issued`); the client picks its localised copy from it'),
		title: z.string().describe('Title rendered when the notification was created'),
		body: z.string().nullable().describe('Body rendered when the notification was created; null when the template has none'),
		tags: z.array(z.string()).describe('Free tags of the template'),
		variables: z.record(z.string(), z.string()).nullable().describe('Values the template was rendered with; null when none'),
		metadata: z.record(z.string(), z.unknown()).nullable().describe('Open payload of the event (deep-link data and similar); null when none'),
		channel: z.enum(NOTIFICATION_CHANNEL_VALUES).describe('Delivery channel; the inbox only holds `in_app` rows today'),
		status: z.enum(NOTIFICATION_STATUS_VALUES).describe('`sent` until the recipient reads it, then `read`; the other values are reserved'),
		sentAt: docTimestamp('When it was delivered to the inbox').nullable(),
		readAt: docTimestamp('When the recipient read it; null while unread').nullable(),
		sourceType: z.string().nullable().describe('Kind of record that produced it (e.g. an invoice); null when none'),
		sourceId: z.string().nullable().describe('Id of the record that produced it; null when none'),
		createdAt: docTimestamp('When the notification was created'),
	})
	.meta({ id: 'NotificationRecord' });

/** `data` of the unread counter. */
export const notificationUnreadCountSchema = z.object({
	count: z.number().int().describe('Number of the caller\'s notifications not yet read'),
});

/** `data` of mark-all-read. */
export const notificationReadAllSchema = z.object({
	changed: z.number().int().describe('How many unread notifications were marked read (0 when the inbox was already read)'),
});
