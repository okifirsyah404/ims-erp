import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { OUTBOX_SERVICE_TOKEN } from '../constants/di';
import { idParamSchema, outboxListQuerySchema } from '../contracts/outbox.contract';
import { outboxEventSchema, outboxSummarySchema } from '../contracts/outbox-response.contract';
import type { OutboxService } from '../services/outbox.service';

/** Drift guards: the documented `data` schemas must equal what the service returns. */
export type TOutboxDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<OutboxService['list']>>['data'][number], typeof outboxEventSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<OutboxService['retry']>>, typeof outboxEventSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<OutboxService['summary']>>, typeof outboxSummarySchema>>,
];

/**
 * The n8n event log (`/automation/outbox`, M04). Reading needs
 * `automation:read_log`; sending an event again `automation:execute`.
 */
export class OutboxController {
	static plugin() {
		const service = container.resolve(OUTBOX_SERVICE_TOKEN);

		return domainPlugin({ name: 'automation-outbox', prefix: '/automation/outbox', tags: ['Automation'], guards: 'erp' })
			.get('', async ({ query }) => okPaginated(await service.list(outboxListQuerySchema.parse(query))), {
				erp: { permission: ['automation:read_log'] },
				detail: routeDoc({
					summary: 'List events sent to n8n',
					description:
						'The log of ERP events delivered (or waiting to be delivered) to the n8n webhook, newest first, company-wide. Each row carries the stored `payload` exactly as it is sent to n8n, which can include customer contact data, plus the outcome of the last delivery attempt (`status`, `responseStatus`, `errorMessage`).',
					permission: ['automation:read_log'],
					query: outboxListQuerySchema,
					response: outboxEventSchema,
					paginated: true,
				}),
			})
			.get('/summary', async () => ok(await service.summary()), {
				erp: { permission: ['automation:read_log'] },
				detail: routeDoc({
					summary: 'Summarise the n8n event log',
					description:
						'Number of events per status (`pending`, `published`, `failed`) and whether the n8n webhook (URL and signing secret) is configured at all. Only the boolean is returned, never the URL or the secret.',
					permission: ['automation:read_log'],
					response: outboxSummarySchema,
				}),
			})
			.post('/:id/retry', async ({ params }) => ok(await service.retry(idParamSchema.parse(params).id)), {
				erp: { permission: ['automation:execute'] },
				detail: routeDoc({
					summary: 'Send an n8n event again',
					description:
						"Makes one delivery attempt now: the event is POSTed as JSON to the n8n webhook (an external service) with `X-Erp-Event-Id`, `X-Erp-Event-Type`, `X-Erp-Timestamp` and an HMAC-SHA256 `X-Erp-Signature`; the body carries the event id, topic, `occurredAt`, the aggregate (type and id) and the stored payload. The attempt is counted and its outcome stored on the row: 2xx makes it `published`; a refusal or an unreachable webhook (10 s timeout) makes it `failed` with the reason; with no webhook configured it stays `pending`. The request answers 200 with the updated event whatever the outcome, so read `status`. An event already `published` is returned unchanged and nothing is sent.",
					permission: ['automation:execute'],
					params: idParamSchema,
					response: outboxEventSchema,
					successDescription: 'The event after the attempt (check `status`; the HTTP status is 200 even when delivery failed)',
					errors: { 404: 'The event does not exist (`automation.outboxNotFound`)' },
				}),
			});
	}
}
