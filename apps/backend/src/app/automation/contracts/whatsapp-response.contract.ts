import { z } from 'zod';
import {
	CONVERSATION_STATUSES,
	HANDOFF_REASONS,
	MESSAGE_AUTHORS,
	MESSAGE_DIRECTIONS,
	MESSAGE_STATUSES,
} from '@drizzle/schemas/automation.schema';
import { docId, docTimestamp, docUserId } from '@http/openapi-fields';

/** Columns of one WhatsApp chat (shared by the list row and the detail). */
const conversationShape = {
	id: docId('Conversation id'),
	chatId: z.string().describe('WAHA chat id (e.g. `628123456789@c.us`); replies are sent to it'),
	phone: z.string().describe('Customer phone number, digits only, without `+`'),
	contactName: z.string().nullable().describe('Name WhatsApp reports for the contact; null when unknown'),
	status: z
		.enum(CONVERSATION_STATUSES)
		.describe('`assistant`: the assistant answers; `handoff`: an admin owns the chat and the assistant is silent; `closed`: done (the next customer message reopens it with the assistant)'),
	handoffReason: z
		.enum(HANDOFF_REASONS)
		.nullable()
		.describe('Why the assistant handed the chat to the admins; null when it never did (an admin reply alone does not set it) and after a resume'),
	handoffAt: docTimestamp('When the chat went to the admins').nullable(),
	assignedUserId: docUserId('Admin who replied last and holds the chat; null when unassigned').nullable(),
	leadId: docId('Project lead created from this chat; null until an admin turns it into a lead').nullable(),
	lastMessageAt: docTimestamp('When the last message (either direction) was logged'),
	lastInboundAt: docTimestamp('When the customer last wrote').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Soft-delete time; always null on the chats the API returns').nullable(),
};

/** One WhatsApp chat as written to the database (`data` of resume, close and lead capture). */
export const whatsappConversationSchema = z.object(conversationShape).meta({ id: 'WhatsappConversation' });

/** One chat in the list: the chat plus the text of its latest message. */
export const whatsappConversationRowSchema = z
	.object({
		...conversationShape,
		lastMessage: z.string().nullable().describe('Body of the latest message (`[media]` for a media message without text); null when the chat has no messages'),
	})
	.meta({ id: 'WhatsappConversationRow' });

/** One logged WhatsApp message. */
export const whatsappMessageSchema = z
	.object({
		id: docId('Message id'),
		conversationId: docId('Chat the message belongs to'),
		direction: z.enum(MESSAGE_DIRECTIONS).describe('`inbound` from the customer, `outbound` sent by the ERP'),
		author: z.enum(MESSAGE_AUTHORS).describe('Who wrote it: `customer`, `assistant` (AI answer), `admin` (an ERP user) or `system` (holding reply)'),
		externalId: z.string().nullable().describe('WhatsApp message id; inbound webhooks are deduped on it; null until WAHA confirms an outbound one'),
		body: z.string().describe('Message text (`[media]` for a media message without text)'),
		status: z
			.enum(MESSAGE_STATUSES)
			.describe('Inbound: `received`, then `processed`. Outbound: `pending`, then `sent` or `failed` (see `errorMessage`)'),
		faqEntryId: docId('FAQ entry the assistant answered from; null otherwise').nullable(),
		sentBy: docUserId('Admin who sent it; null for customer, assistant and system messages').nullable(),
		errorMessage: z.string().nullable().describe('Why the last send failed (at most 500 characters); null when it did not fail'),
		attempts: z.number().int().describe('How many times a send was tried'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Soft-delete time; always null on the messages the API returns').nullable(),
	})
	.meta({ id: 'WhatsappMessage' });

/** One chat with its latest 200 messages, oldest first. */
export const whatsappConversationDetailSchema = z
	.object({
		...conversationShape,
		messages: z.array(whatsappMessageSchema).describe('The latest 200 messages of the chat, oldest first'),
	})
	.meta({ id: 'WhatsappConversationDetail' });

/** `data` of the integration status. */
export const whatsappStatusSchema = z.object({
	gateway: z.boolean().describe('WAHA (the WhatsApp gateway) has a URL and API key in server config'),
	webhook: z.boolean().describe('The key WAHA signs inbound webhooks with is configured'),
	assistant: z.boolean().describe('An AI provider is configured for the assistant'),
	counts: z
		.record(z.string(), z.number().int())
		.describe('Number of chats per status (`assistant`, `handoff`, `closed`); a status with no chats is absent'),
});

/** One FAQ entry the assistant may answer from. */
export const faqEntrySchema = z
	.object({
		id: docId('FAQ entry id'),
		question: z.string().describe('The question as customers ask it'),
		answer: z.string().describe('The approved answer'),
		keywords: z.string().nullable().describe('Comma separated words that also match this entry'),
		isActive: z.boolean().describe('Only active entries reach the assistant'),
		sortOrder: z.number().int().describe('Lower numbers come first'),
		createdBy: docUserId('User who added the entry').nullable(),
		updatedBy: docUserId('User who last edited the entry').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Soft-delete time; always null on the entries the API returns').nullable(),
	})
	.meta({ id: 'FaqEntry' });

/** `data` of the FAQ removal. */
export const faqRemovedSchema = z.object({ removed: z.boolean().describe('Always true: the entry was soft-deleted') });
