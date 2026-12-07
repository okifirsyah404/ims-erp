import { requireStaff } from '@authorization/require-staff';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { WEBHOOK_SERVICE_TOKEN } from '../constants/di';
import {
	createWebhookSchema,
	deliveryIdParamSchema,
	deliveryListQuerySchema,
	deliveryViewSchema,
	subscribableTopicSchema,
	updateWebhookSchema,
	webhookIdParamSchema,
	webhookListQuerySchema,
	webhookViewSchema,
	webhookWithSecretSchema,
} from '../contracts/webhook.contract';
import type { WebhookService } from '../services/webhook.service';

/** Drift guards: the documented `data` schemas must equal what the service returns. */
export type TWebhookDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<WebhookService['list']>>['data'][number], typeof webhookViewSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<WebhookService['create']>>, typeof webhookWithSecretSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<WebhookService['update']>>, typeof webhookViewSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<WebhookService['deliveries']>>['data'][number], typeof deliveryViewSchema>>,
];

const PERMISSION = ['integration:manage'] as const;
const GUARD = { permission: PERMISSION, session: 'required', policy: requireStaff } as const;
const NOT_FOUND = { 404: 'The webhook does not exist (`automation.webhookNotFound`)' };
const URL_OR_TOPIC = '422: an http, private or invalid URL (`automation.webhookUrl.*`), or a topic you may not read (`automation.webhookTopicNotAllowed`)';

/**
 * Webhooks and their deliveries (`/automation/webhooks`, ADR-0034, BE-5-2).
 *
 * @remarks
 * `/webhooks/*` is the inbound provider edge (another module); these are the
 * outbound registrations. Every route needs `integration:manage` and a
 * signed-in staff member (payloads may hold customer contact data).
 */
export class WebhookController {
	static plugin() {
		const service = container.resolve(WEBHOOK_SERVICE_TOKEN);

		return domainPlugin({ name: 'automation-webhooks', prefix: '/automation/webhooks', tags: ['Automation'], guards: 'erp' })
			.get('', async ({ query }) => okPaginated(await service.list(webhookListQuerySchema.parse(query))), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'List webhooks',
					description: 'Registered webhooks, newest first. The signing secret is never returned.',
					permission: [...PERMISSION],
					query: webhookListQuerySchema,
					response: webhookViewSchema,
					paginated: true,
				}),
			})
			.get('/topics', async ({ erp }) => ok(await service.subscribableTopics({ userId: erp.session.user.id })), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'Topics you may subscribe to',
					description: 'Every event topic whose read permission you hold, with that permission.',
					permission: [...PERMISSION],
					response: z.array(subscribableTopicSchema),
				}),
			})
			.post(
				'',
				async ({ body, erp, set }) => {
					set.status = 201;
					return created(await service.create({ userId: erp.session.user.id }, createWebhookSchema.parse(body)));
				},
				{
					erp: GUARD,
					detail: routeDoc({
						summary: 'Register a webhook',
						description:
							'Registers an https URL for the chosen topics. Every event is POSTed as JSON `{ id, topic, version: 1, occurredAt, aggregate: { type, id }, data }` with `X-Webhook-Id` (dedupe on it), `X-Webhook-Timestamp` and `X-Webhook-Signature: sha256=<hex HMAC-SHA256(secret, timestamp + "." + body)>`; any 2xx is success, 8 attempts over about 24 hours. **The secret is in this response only.**',
						permission: [...PERMISSION],
						body: createWebhookSchema,
						response: webhookWithSecretSchema,
						status: 201,
						errors: { 422: URL_OR_TOPIC, 503: '`WEBHOOK_SECRET_KEY` is not set (`automation.webhookSecretKeyMissing`)' },
					}),
				},
			)
			.patch('/:id', async ({ params, body, erp }) => ok(await service.update({ userId: erp.session.user.id }, webhookIdParamSchema.parse(params).id, updateWebhookSchema.parse(body))), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'Edit a webhook',
					description: 'Changes the name, URL, topics or active switch. The secret stays.',
					permission: [...PERMISSION],
					params: webhookIdParamSchema,
					body: updateWebhookSchema,
					response: webhookViewSchema,
					errors: { ...NOT_FOUND, 422: URL_OR_TOPIC },
				}),
			})
			.delete(
				'/:id',
				async ({ params }) => {
					await service.remove(webhookIdParamSchema.parse(params).id);
					return ok(null);
				},
				{
					erp: GUARD,
					detail: routeDoc({
						summary: 'Delete a webhook',
						description: 'Soft-deletes the webhook; it receives nothing more. Its delivery history stays until the 90-day purge.',
						permission: [...PERMISSION],
						params: webhookIdParamSchema,
						response: z.null(),
						errors: NOT_FOUND,
					}),
				},
			)
			.post('/:id/rotate-secret', async ({ params }) => ok(await service.rotateSecret(webhookIdParamSchema.parse(params).id)), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'Rotate the signing secret',
					description: 'Replaces the signing secret at once. **The new secret is in this response only.**',
					permission: [...PERMISSION],
					params: webhookIdParamSchema,
					response: webhookWithSecretSchema,
					errors: { ...NOT_FOUND, 503: '`WEBHOOK_SECRET_KEY` is not set (`automation.webhookSecretKeyMissing`)' },
				}),
			})
			.post('/:id/test', async ({ params, erp }) => ok(await service.test({ userId: erp.session.user.id }, webhookIdParamSchema.parse(params).id)), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'Send a test event',
					description: 'Queues a `webhook.test` event to this webhook only and returns its delivery; follow its status in the deliveries list.',
					permission: [...PERMISSION],
					params: webhookIdParamSchema,
					response: deliveryViewSchema,
					errors: NOT_FOUND,
				}),
			})
			.get(
				'/:id/deliveries',
				async ({ params, query }) =>
					okPaginated(await service.deliveries({ ...deliveryListQuerySchema.parse(query), webhookId: webhookIdParamSchema.parse(params).id })),
				{
					erp: GUARD,
					detail: routeDoc({
						summary: "List a webhook's deliveries",
						description: 'Deliveries to one webhook, newest first, with the payload as sent.',
						permission: [...PERMISSION],
						params: webhookIdParamSchema,
						query: deliveryListQuerySchema,
						response: deliveryViewSchema,
						paginated: true,
						errors: {},
					}),
				},
			)
			.get('/deliveries', async ({ query }) => okPaginated(await service.deliveries(deliveryListQuerySchema.parse(query))), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'List deliveries',
					description: 'Every delivery, newest first; filter by webhook, topic and status. Payloads may hold customer contact data.',
					permission: [...PERMISSION],
					query: deliveryListQuerySchema,
					response: deliveryViewSchema,
					paginated: true,
				}),
			})
			.post('/deliveries/:id/resend', async ({ params }) => ok(await service.resend(deliveryIdParamSchema.parse(params).id)), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'Resend a delivery',
					description: 'Starts a new round of attempts for this delivery (same event id, so consumers can dedupe).',
					permission: [...PERMISSION],
					params: deliveryIdParamSchema,
					response: deliveryViewSchema,
					errors: { 404: 'The delivery does not exist (`automation.deliveryNotFound`)' },
				}),
			});
	}
}
