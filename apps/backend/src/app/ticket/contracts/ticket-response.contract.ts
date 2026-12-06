import { z } from 'zod';
import { COMMENT_AUTHOR_TYPES, COMMENT_VISIBILITIES, TICKET_CHANNELS, TICKET_PRIORITIES, TICKET_STATUSES, TICKET_TYPES } from '@drizzle/schemas/ticket.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/** A member of the organization, as the ticket screens name people. */
export const ticketPersonSchema = z
	.object({
		userId: docUserId('Id of the user'),
		name: z.string().describe('Display name of the user'),
	})
	.meta({ id: 'TicketPerson' });

/** A service ticket with its assignee, as every ticket route returns it. */
export const ticketRecordSchema = z
	.object({
		id: docId(),
		code: z.string().describe('Ticket number, allocated when the ticket is opened (per-schema code numbering)'),
		ticketType: z.enum(TICKET_TYPES).describe('Kind of work'),
		parentTicketId: docId('Parent ticket; a parent closes only when its children are closed').nullable(),
		ticketTemplateId: docId('Ticket template (reserved; no template table yet)').nullable(),
		customerId: docId('Customer the ticket was opened for (logical reference to the customer module)').nullable(),
		companyId: docId('Company of the customer (logical reference)').nullable(),
		customerName: z.string().describe('Customer name as it was when the ticket was opened'),
		projectId: docId('Project the device belongs to (logical reference)').nullable(),
		warrantyId: docId('Warranty certificate (logical reference)').nullable(),
		itemSerialId: docId('Registered serial (logical reference)').nullable(),
		productUnitId: z.string().nullable().describe('Product unit the ticket is about (DB-10-1); null when none'),
		componentUnitId: z.string().nullable().describe('Component unit the ticket is about (DB-10-1); null when none'),
		serialNumber: z.string().nullable().describe('Serial number of the device, when reported'),
		deviceDescription: z.string().nullable().describe('Device as described by the reporter or found by the warranty check'),
		channel: z.enum(TICKET_CHANNELS).describe('How the problem was reported'),
		reporterName: z.string().describe('Who reported the problem'),
		reporterContact: z.string().nullable().describe('Phone, e-mail or other contact of the reporter'),
		complaint: z.string().describe('The reported problem'),
		priority: z.enum(TICKET_PRIORITIES).describe('Priority'),
		reportedAt: docTimestamp('When the problem was reported'),
		inWarranty: z.boolean().describe('Warranty status stored at the report time'),
		warrantyEndsOn: docDate('End of the warranty found at the report time').nullable(),
		warrantyCode: z.string().nullable().describe('Number of the warranty certificate that covers the device'),
		status: z.enum(TICKET_STATUSES).describe('State: `new` → `in_progress` → `resolved` → `closed` (`resolved` may reopen to `in_progress`)'),
		assigneeUserId: docUserId('Technician in charge').nullable(),
		resolution: z.string().nullable().describe('What was done; set when resolved'),
		serviceCost: docMoney('Service cost entered at resolve time, IDR minor units; 0 until resolved'),
		resolvedBy: docUserId('User who resolved the ticket').nullable(),
		resolvedAt: docTimestamp('When the ticket was resolved').nullable(),
		confirmedByName: z.string().nullable().describe("Customer representative who confirmed the fix (set at close)"),
		confirmationChannel: z.enum(TICKET_CHANNELS).describe('How the customer confirmed (set at close)').nullable(),
		confirmedAt: docTimestamp('When the customer confirmed').nullable(),
		closedBy: docUserId('User who closed the ticket').nullable(),
		closedAt: docTimestamp('When the ticket was closed').nullable(),
		createdBy: docUserId('User who opened the ticket').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Soft-delete time; live tickets are always `null`').nullable(),
		assignee: ticketPersonSchema.nullable().describe('The assigned technician, `null` when unassigned'),
	})
	.meta({ id: 'TicketRecord' });

/** One message of a ticket's thread (staff view). */
export const ticketMessageSchema = z
	.object({
		id: docId(),
		ticketId: docId(),
		authorType: z.enum(COMMENT_AUTHOR_TYPES).describe('`staff` or `customer`'),
		authorUserId: docUserId('Author (staff user or the customer portal login)').nullable(),
		authorName: z.string().describe('Author name as it was when written'),
		body: z.string().describe('Message text'),
		visibility: z.enum(COMMENT_VISIBILITIES).describe('`internal` = staff only, `customer` = also shown in the customer portal'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Soft-delete time; live messages are always `null`').nullable(),
	})
	.meta({ id: 'TicketMessage' });

/** The warranty check shown live in the new-ticket form. */
export const ticketWarrantyCheckSchema = z.object({
	customerId: docId('Customer the serial was shipped to, when known').nullable(),
	projectId: docId('Project found through the serial or the request').nullable(),
	projectCode: z.string().nullable().describe('Code of that project'),
	deviceDescription: z.string().nullable().describe('Device found for the serial'),
	inWarranty: z.boolean().describe('Whether the device is under warranty today (Asia/Jakarta business date)'),
	warrantyEndsOn: docDate('End of the warranty').nullable(),
	warrantyCode: z.string().nullable().describe('Warranty certificate number'),
	warrantySource: z
		.enum(['certificate', 'serial', 'product'])
		.nullable()
		.optional()
		.describe("Where the end date came from: the project's certificate, the unit's own warranty date, or delivery date + the product's standard months; `null` when nothing gives a warranty"),
	serialKnown: z.boolean().nullable().optional().describe('Whether the given serial was found (shipped or registered); `null` without a serial'),
});

