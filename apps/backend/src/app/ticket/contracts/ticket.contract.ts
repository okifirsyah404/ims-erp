import type { TTx } from '@drizzle/types';
import { z } from 'zod';
import {
	COMMENT_VISIBILITIES,
	TICKET_CHANNELS,
	TICKET_STATUSES,
	type TTicketMessageInsert,
	type TTicketMessageSelect,
	type TTicketInsert,
	type TTicketSelect,
} from '@drizzle/schemas/ticket.schema';
import type { TPaginationResult } from '@ims-erp/common';

/**
 * Request schemas for service tickets (`/service-tickets`, ADR-0011 step 6c).
 * Money is IDR minor units.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

export const createTicketSchema = z.object({
	customerId: z.uuid().describe('Active customer the ticket is opened for'),
	projectId: z.uuid().nullish().describe("Project of the device; must belong to the customer. Defaults to the project the warranty check finds"),
	serialNumber: optionalText(100).describe('Serial number of the device; its warranty is checked'),
	deviceDescription: optionalText(300).describe('Device description; defaults to the one the warranty check finds'),
	channel: z.enum(TICKET_CHANNELS).describe('How the problem was reported'),
	reporterName: z.string().trim().min(1).max(200).describe('Who reported the problem'),
	reporterContact: optionalText(200).describe('Contact of the reporter'),
	complaint: z.string().trim().min(1).max(4000).describe('The reported problem'),
	/** Defaults to now. */
	reportedAt: z.coerce.date().nullish().describe('When it was reported (ISO 8601); defaults to now. The warranty is checked at this date'),
});

export const assignTicketSchema = z.object({
	assigneeUserId: z.string().min(1).describe('User to assign; must be a member who holds `service_ticket:update`'),
});

export const resolveTicketSchema = z.object({
	resolution: z.string().trim().min(1).max(4000).describe('What was done'),
	serviceCost: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0).describe('Service cost, IDR minor units (rupiah × 100); defaults to 0'),
});

export const closeTicketSchema = z.object({
	confirmedByName: z.string().trim().min(1).max(200).describe('Customer representative who confirmed the fix'),
	confirmationChannel: z.enum(TICKET_CHANNELS).describe('How the customer confirmed'),
});

/** Server-side sort of the ticket list (whitelisted columns, id tie-breaker). */
const ticketSortSchema = z.enum(['code', 'status', 'priority', 'reportedAt', 'createdAt']).default('createdAt');
const ticketOrderSchema = z.enum(['asc', 'desc']).default('desc');

export const ticketListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1-100'),
	search: z.string().trim().max(100).optional().describe('Free-text search'),
	status: z.enum(TICKET_STATUSES).optional().describe('Only tickets in this state'),
	/** B-40: one customer's tickets (the customer page history). */
	customerId: z.uuid().optional().describe("Only this customer's tickets (the customer page history)"),
	/** BE-3-6: one project's tickets (the project detail tickets card). */
	projectId: z.uuid().optional().describe("Only this project's tickets (the project detail tickets card)"),
	/** BE-11-1: the service history of one unit (unit detail pages). */
	productUnitId: z.uuid().optional().describe('Only tickets about this product unit; not together with `componentUnitId` (422)'),
	componentUnitId: z.uuid().optional().describe('Only tickets about this component unit; not together with `productUnitId` (422)'),
	sort: ticketSortSchema.describe('Sort column'),
	order: ticketOrderSchema.describe('Sort direction'),
});

export const warrantyCheckQuerySchema = z.object({
	serialNumber: z.string().trim().max(100).optional().describe('Serial number to look up'),
	projectId: z.uuid().optional().describe('Project to look up'),
});

export const ticketIdParamSchema = z.object({ id: z.uuid().describe('Ticket id') });

/** Staff comment on a ticket: an internal note or a reply the customer sees in the portal (ERP-0022). */
export const ticketCommentSchema = z.object({
	body: z.string().trim().min(1).max(4000).describe('Message text'),
	visibility: z.enum(COMMENT_VISIBILITIES).default('internal').describe('`internal` (default) = staff only; `customer` = also shown in the customer portal'),
});
export type TTicketCommentRequest = z.output<typeof ticketCommentSchema>;

/** A ticket opened by the customer in the portal (ERP-0022). */
export type TPortalTicketRequest = {
	subject: string;
	description: string;
	projectId: string | null;
	serialNumber: string | null;
	deviceDescription: string | null;
};

/**
 * A ticket as the customer sees it (portal DTO, ERP-0022): no service cost,
 * no internal notes, no staff ids.
 */
export type TPortalTicket = {
	id: string;
	code: string;
	status: TTicketSelect['status'];
	complaint: string;
	serialNumber: string | null;
	deviceDescription: string | null;
	projectId: string | null;
	inWarranty: boolean;
	warrantyEndsOn: string | null;
	reportedAt: Date;
	resolution: string | null;
	resolvedAt: Date | null;
	closedAt: Date | null;
	assigneeName: string | null;
	messageCount: number;
	lastMessage: TPortalTicketMessage | null;
};

export type TPortalTicketMessage = {
	id: string;
	authorType: 'staff' | 'customer';
	authorName: string;
	body: string;
	createdAt: Date;
};

export type TPortalTicketDetail = TPortalTicket & { messages: TPortalTicketMessage[] };

/** The portal login acting on the ticket (from the portal guard). */
export type TPortalActor = { userId: string; name: string; email: string; customerId: string };

export type TTicketMessageData = Omit<TTicketMessageInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** Persistence port for `aftersales.service_ticket_comments` (live rows, oldest first). */
export interface ITicketMessageRepository {
	list(ticketId: string, visibility?: 'customer'): Promise<TTicketMessageSelect[]>;
	/** Count and latest customer-visible comment per ticket, for the portal list. */
	latestCustomerVisible(ticketIds: string[]): Promise<Map<string, { latest: TTicketMessageSelect; count: number }>>;
	create(data: TTicketMessageData): Promise<TTicketMessageSelect>;
}

export type TCreateTicketRequest = z.output<typeof createTicketSchema>;
export type TTicketListQuery = z.output<typeof ticketListQuerySchema>;

export type TTicketCreateData = Omit<TTicketInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/**
 * Persistence port for `aftersales.service_tickets` (live rows). State
 * changes are guarded on the current status inside the update (`null` = the
 * ticket was no longer in an allowed state).
 */
export interface ITicketRepository {
	paginate(query: TTicketListQuery & { assigneeUserId?: string }): Promise<TPaginationResult<TTicketSelect>>;
	findById(id: string): Promise<TTicketSelect | null>;
	/** Every live ticket of a customer, newest first (portal, ERP-0022). */
	listByCustomer(customerId: string): Promise<TTicketSelect[]>;
	/** BE-3-6: whether any live ticket names the project (the order-cancel rule of DB-3-6). */
	hasProjectTickets(projectId: string): Promise<boolean>;
	/** `tx` joins the caller's transaction (number allocation, P7-5). */
	create(data: TTicketCreateData, tx?: TTx): Promise<TTicketSelect>;
	transition(
		id: string,
		from: TTicketSelect['status'][],
		data: Partial<Omit<TTicketInsert, 'id' | 'code' | 'createdAt' | 'deletedAt'>>,
	): Promise<TTicketSelect | null>;
}
