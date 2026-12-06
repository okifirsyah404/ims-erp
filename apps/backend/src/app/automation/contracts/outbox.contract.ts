import { z } from 'zod';
import { OUTBOX_STATUSES, type TOutboxInsert, type TOutboxSelect } from '@drizzle/schemas/automation.schema';
import type { TPaginationResult } from '@ims-erp/common';

/**
 * Business events (M04): the outbox log and its persistence port. Delivery to
 * n8n was removed by ADR-0034; registered webhooks replace it (BE-5-2).
 */

/** Topics the ERP publishes (stage 1: lead.created; stage 2: the rest). */
export const OUTBOX_TOPICS = [
	'lead.created',
	'invoice.issued',
	'receipt.recorded',
	'license.due',
	'service_ticket.updated',
	// ERP-0066: daily sales follow-up reminders (weekdays).
	'lead.follow_up_due',
	'quotation.follow_up_due',
	// ERP-0067: a quotation was sent; carries its PDF link when rendered.
	'quotation.sent',
	// ERP-0012: supplier bills booked, and the daily due reminders.
	'supplier_bill.recorded',
	'supplier_bill.due',
	// ERP-0068: purchase return approvals, shipping and cancellations.
	'purchase_return.updated',
	// ERP-0065: sales return approvals, receipts and cancellations.
	'sales_return.updated',
] as const;
export type OutboxTopic = (typeof OUTBOX_TOPICS)[number];

export const outboxListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	status: z.enum(OUTBOX_STATUSES).optional().describe('Only events in this state: `pending`, `published` or `failed`'),
	topic: z.enum(OUTBOX_TOPICS).optional().describe('Only events of this topic'),
});
export type TOutboxListQuery = z.output<typeof outboxListQuerySchema>;
export const idParamSchema = z.object({ id: z.uuid().describe('Outbox event id (uuid)') });

/** Persistence port of `automation.outbox_messages`. */
export interface IOutboxRepository {
	/** `null` when a row with the same `dedupeKey` already exists. */
	create(data: Omit<TOutboxInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>): Promise<TOutboxSelect | null>;
	findById(id: string): Promise<TOutboxSelect | null>;
	paginate(query: TOutboxListQuery): Promise<TPaginationResult<TOutboxSelect>>;
	countByStatus(): Promise<Record<string, number>>;
}
