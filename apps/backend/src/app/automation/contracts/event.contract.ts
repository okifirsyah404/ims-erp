import { z } from 'zod';
import type { ErpResource } from '@ims-erp/common';
import { erpStatements } from '@ims-erp/common';
import type { TEventInsert, TEventSelect } from '@drizzle/schemas/automation.schema';

/**
 * Business events (ADR-0034, BE-5-2): the topics the ERP publishes, who may
 * read each one, and the persistence port of `automation.events`.
 */

/** Topics the ERP publishes. */
export const EVENT_TOPICS = [
	'lead.created',
	'lead.follow_up_due',
	'quotation.submitted',
	'quotation.approved',
	'quotation.sent',
	'quotation.won',
	'quotation.lost',
	'quotation.follow_up_due',
	'invoice.issued',
	'receipt.recorded',
	'license.due',
	'service_ticket.updated',
	'supplier_bill.recorded',
	'supplier_bill.due',
	'purchase_return.updated',
	'sales_return.updated',
] as const;
export type EventTopic = (typeof EVENT_TOPICS)[number];

/** The synthetic topic of `POST /automation/webhooks/:id/test`; never in the feed. */
export const WEBHOOK_TEST_TOPIC = 'webhook.test';

/**
 * Who may read an event: the read permission of its topic's module (ADR-0034
 * Q12, Q34). Used by the feed, webhook subscriptions and deliveries alike.
 */
export const TOPIC_PERMISSIONS: Record<EventTopic, `${ErpResource}:${string}`> = {
	'lead.created': 'lead:read',
	'lead.follow_up_due': 'lead:read',
	'quotation.submitted': 'quotation:read',
	'quotation.approved': 'quotation:read',
	'quotation.sent': 'quotation:read',
	'quotation.won': 'quotation:read',
	'quotation.lost': 'quotation:read',
	'quotation.follow_up_due': 'quotation:read',
	'invoice.issued': 'invoice:read',
	'receipt.recorded': 'invoice:read',
	'license.due': 'license:read',
	'service_ticket.updated': 'service_ticket:read',
	'supplier_bill.recorded': 'bill:read',
	'supplier_bill.due': 'bill:read',
	'purchase_return.updated': 'purchase_return:read',
	'sales_return.updated': 'sales_return:read',
};

/**
 * Fails at startup when a topic maps to a permission the catalog does not
 * know (a renamed resource would otherwise hide events from everyone).
 */
export function assertTopicPermissions(): void {
	for (const topic of EVENT_TOPICS) {
		const permission = TOPIC_PERMISSIONS[topic];
		const [resource, action] = permission.split(':') as [string, string];
		const actions = (erpStatements as Record<string, readonly string[]>)[resource];
		if (!actions?.includes(action)) throw new Error(`Event topic ${topic} maps to unknown permission ${permission}`);
	}
}

/** `quotation:read` → `{ resource: 'quotation', action: 'read' }`. */
export function splitPermission(permission: string): { resource: string; action: string } {
	const [resource, action] = permission.split(':') as [string, string];
	return { resource, action };
}

export const eventFeedQuerySchema = z.object({
	after: z.uuid().optional().describe('Cursor: the `id` of the last event you processed; omit to start from the oldest kept event'),
	limit: z.coerce.number().int().min(1).max(500).default(100).describe('Events per page, 1 to 500'),
	topic: z.enum(EVENT_TOPICS).optional().describe('Only events of this topic'),
});
export type TEventFeedQuery = z.output<typeof eventFeedQuerySchema>;

/** Persistence port of `automation.events`. */
export interface IEventRepository {
	/** `null` when a row with the same `dedupeKey` already exists. */
	create(data: Omit<TEventInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>): Promise<TEventSelect | null>;
	findById(id: string): Promise<TEventSelect | null>;
	/** Live events with `id > after`, ascending, limited to `topics`. */
	feed(query: { after?: string; limit: number; topics: readonly string[] }): Promise<TEventSelect[]>;
}
