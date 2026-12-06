import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { OUTBOX_SERVICE_TOKEN } from '../constants/di';
import { outboxListQuerySchema } from '../contracts/outbox.contract';
import { outboxEventSchema, outboxSummarySchema } from '../contracts/outbox-response.contract';
import type { OutboxService } from '../services/outbox.service';

/** Drift guards: the documented `data` schemas must equal what the service returns. */
export type TOutboxDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<OutboxService['list']>>['data'][number], typeof outboxEventSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<OutboxService['summary']>>, typeof outboxSummarySchema>>,
];

/**
 * The business event log (`/automation/outbox`, M04). Reading needs
 * `automation:read_log`.
 */
export class OutboxController {
	static plugin() {
		const service = container.resolve(OUTBOX_SERVICE_TOKEN);

		return domainPlugin({ name: 'automation-outbox', prefix: '/automation/outbox', tags: ['Automation'], guards: 'erp' })
			.get('', async ({ query }) => okPaginated(await service.list(outboxListQuerySchema.parse(query))), {
				erp: { permission: ['automation:read_log'] },
				detail: routeDoc({
					summary: 'List business events',
					description:
						'The log of business events recorded by the ERP, newest first, company-wide. Each row carries the stored `payload`, which can include customer contact data.',
					permission: ['automation:read_log'],
					query: outboxListQuerySchema,
					response: outboxEventSchema,
					paginated: true,
				}),
			})
			.get('/summary', async () => ok(await service.summary()), {
				erp: { permission: ['automation:read_log'] },
				detail: routeDoc({
					summary: 'Summarise the business event log',
					description:
						'Number of events per status (`pending`, `published`, `failed`).',
					permission: ['automation:read_log'],
					response: outboxSummarySchema,
				}),
			});
	}
}
