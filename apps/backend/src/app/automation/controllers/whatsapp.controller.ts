import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { WHATSAPP_SERVICE_TOKEN } from '../constants/di';
import { conversationListQuerySchema, idParamSchema, replyBodySchema } from '../contracts/whatsapp.contract';
import {
	whatsappConversationDetailSchema,
	whatsappConversationRowSchema,
	whatsappConversationSchema,
	whatsappMessageSchema,
	whatsappStatusSchema,
} from '../contracts/whatsapp-response.contract';
import type { WhatsappService } from '../services/whatsapp.service';

/** Drift guards: the documented `data` schemas must equal what the service returns. */
export type TWhatsappDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<WhatsappService['status']>>, typeof whatsappStatusSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<WhatsappService['list']>>['data'][number], typeof whatsappConversationRowSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<WhatsappService['get']>>, typeof whatsappConversationDetailSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<WhatsappService['reply']>>, typeof whatsappMessageSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<WhatsappService['retry']>>, typeof whatsappMessageSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<WhatsappService['captureLead']>>, typeof whatsappConversationSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<WhatsappService['resume']>>, typeof whatsappConversationSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<WhatsappService['close']>>, typeof whatsappConversationSchema>>,
];

const CONVERSATION_NOT_FOUND = 'The chat does not exist (`automation.whatsappNotFound.conversation`)';

/**
 * WhatsApp inbox (`/automation/whatsapp`, M04 stage 2): conversations, the
 * handoff queue and admin replies. Reading needs `whatsapp:read`; replying,
 * handing back to the assistant, closing, resending and turning a chat into
 * a project lead `whatsapp:reply`.
 */
export class WhatsappController {
	static plugin() {
		const service = container.resolve(WHATSAPP_SERVICE_TOKEN);
		const id = (params: unknown) => idParamSchema.parse(params).id;

		return domainPlugin({ name: 'automation-whatsapp', prefix: '/automation/whatsapp', tags: ['Automation'], guards: 'erp' })
			.get('/status', async () => ok(await service.status()), {
				erp: { permission: ['whatsapp:read'] },
				detail: routeDoc({
					summary: 'Show the WhatsApp integration status',
					description:
						'Which parts of the WhatsApp assistant are configured in server config (WAHA gateway, webhook signing key, AI provider) and how many chats are in each status. Only booleans and counts are returned, never the URLs or keys.',
					permission: ['whatsapp:read'],
					response: whatsappStatusSchema,
				}),
			})
			.get('/conversations', async ({ query }) => okPaginated(await service.list(conversationListQuerySchema.parse(query))), {
				erp: { permission: ['whatsapp:read'] },
				detail: routeDoc({
					summary: 'List WhatsApp chats',
					description:
						'Chats with the company number, the most recently active first, each with the text of its latest message. Filter by status or by part of the phone number or contact name. The list is company-wide (no organization filter).',
					permission: ['whatsapp:read'],
					query: conversationListQuerySchema,
					response: whatsappConversationRowSchema,
					paginated: true,
				}),
			})
			.get('/conversations/:id', async ({ params }) => ok(await service.get(id(params))), {
				erp: { permission: ['whatsapp:read'] },
				detail: routeDoc({
					summary: 'Get a WhatsApp chat with its messages',
					description:
						'One chat with its latest 200 messages, oldest first, including failed outbound messages with the reason they failed (use `POST /automation/whatsapp/messages/{id}/retry` to resend one).',
					permission: ['whatsapp:read'],
					params: idParamSchema,
					response: whatsappConversationDetailSchema,
					errors: { 404: CONVERSATION_NOT_FOUND },
				}),
			})
			.post(
				'/conversations/:id/reply',
				async ({ params, body, erp }) => ok(await service.reply(erp.session.user.id, id(params), replyBodySchema.parse(body).text)),
				{
					erp: { permission: ['whatsapp:reply'] },
					detail: routeDoc({
						summary: 'Reply to a WhatsApp chat as an admin',
						description:
							"Takes the chat over and sends the text to the customer through WAHA (an external service). The chat moves to `handoff` and is assigned to the caller (an already handed-off chat keeps its `handoffAt`; a closed chat is reopened as `handoff`, not given back to the assistant), then the text is logged as an outbound `admin` message and sent. **A failed delivery does not fail the request:** it answers 200 with the message in status `failed` and the reason in `errorMessage`; resend it with the retry route. On success the message is `sent`.",
						permission: ['whatsapp:reply'],
						params: idParamSchema,
						body: replyBodySchema,
						response: whatsappMessageSchema,
						successDescription: 'The logged message: `sent`, or `failed` when WAHA refused or could not be reached',
						errors: { 404: CONVERSATION_NOT_FOUND },
					}),
				},
			)
			.post('/conversations/:id/lead', async ({ params, erp }) => ok(await service.captureLead(erp.session.user.id, id(params))), {
				erp: { permission: ['whatsapp:reply'] },
				detail: routeDoc({
					summary: 'Turn a WhatsApp chat into a project lead',
					description:
						"Creates a project lead (source `whatsapp`, unassigned, created by the caller) named after the contact (or the phone number), with the WhatsApp number and the customer's last five text messages as the needs, publishes a `lead.created` event to n8n, and links the lead to the chat (`leadId`). Idempotent per chat: a chat that already has a lead is returned unchanged and no lead is created. Two admins acting at the same moment could each create a lead; only the first is linked to the chat.",
					permission: ['whatsapp:reply'],
					params: idParamSchema,
					response: whatsappConversationSchema,
					successDescription: 'The chat, with `leadId` set',
					errors: { 404: CONVERSATION_NOT_FOUND },
				}),
			})
			.post('/conversations/:id/resume', async ({ params }) => ok(await service.resume(id(params))), {
				erp: { permission: ['whatsapp:reply'] },
				detail: routeDoc({
					summary: 'Give a WhatsApp chat back to the assistant',
					description:
						'Moves a chat in `handoff` or `closed` to `assistant`, clearing the handoff reason, the handoff time and the assigned admin, so the assistant answers the customer again.',
					permission: ['whatsapp:reply'],
					params: idParamSchema,
					response: whatsappConversationSchema,
					errors: {
						404: CONVERSATION_NOT_FOUND,
						409: 'The assistant already answers this chat (`automation.whatsappState.resume`), or another admin changed it first',
					},
				}),
			})
			.post('/conversations/:id/close', async ({ params }) => ok(await service.close(id(params))), {
				erp: { permission: ['whatsapp:reply'] },
				detail: routeDoc({
					summary: 'Close a WhatsApp chat',
					description:
						"Moves a chat in `assistant` or `handoff` to `closed` and clears the assigned admin. Nothing is sent to the customer; the customer's next message reopens the chat with the assistant.",
					permission: ['whatsapp:reply'],
					params: idParamSchema,
					response: whatsappConversationSchema,
					errors: {
						404: CONVERSATION_NOT_FOUND,
						409: 'The chat is already closed (`automation.whatsappState.close`), or another admin changed it first',
					},
				}),
			})
			.post('/messages/:id/retry', async ({ params }) => ok(await service.retry(id(params))), {
				erp: { permission: ['whatsapp:reply'] },
				detail: routeDoc({
					summary: 'Resend a failed WhatsApp message',
					description:
						'Sends the same text again through WAHA (an external service) and counts the attempt. Only an outbound message whose status is `failed` can be resent. Like a reply, a delivery that fails again does not fail the request: it answers 200 with the message still `failed` and the new reason.',
					permission: ['whatsapp:reply'],
					params: idParamSchema,
					response: whatsappMessageSchema,
					successDescription: 'The message: `sent`, or still `failed`',
					errors: {
						404: 'The message (or its chat) does not exist (`automation.whatsappNotFound.message` / `.conversation`)',
						409: 'Only a failed outbound message can be sent again (`automation.whatsappRetry`)',
					},
				}),
			});
	}
}
