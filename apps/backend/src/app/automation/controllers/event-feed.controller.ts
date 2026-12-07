import { PERMISSION_RESOLVER_TOKEN, type IPermissionResolver } from '@authorization/permission-resolver';
import { scopeAllows } from '@authorization/personal-api-key';
import { routeDoc } from '@http/openapi';
import { docTimestamp } from '@http/openapi-fields';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { EVENT_SERVICE_TOKEN } from '../constants/di';
import { eventFeedQuerySchema } from '../contracts/event.contract';

const feedEventSchema = z.object({
	id: z.string().describe('Event id: the cursor, and the id webhook consumers dedupe on'),
	topic: z.string().describe('Event topic'),
	version: z.literal(1).describe('Envelope version'),
	occurredAt: docTimestamp('When the event occurred'),
	aggregate: z.object({ type: z.string().nullable(), id: z.string().nullable() }).describe('The record the event is about'),
	data: z.record(z.string(), z.unknown()).describe('Event data; keys differ per topic'),
});
const feedSchema = z
	.object({
		events: z.array(feedEventSchema).describe('Events after the cursor, oldest first'),
		nextCursor: z.string().nullable().describe('Send as `after` on the next call; unchanged when there was nothing new'),
	})
	.meta({ id: 'EventFeed' });

/**
 * The event feed (`GET /events`, ADR-0034, BE-5-2).
 *
 * @remarks
 * Open to every staff member and to personal API keys: each topic is shown
 * only when the caller holds its read permission (and, for a key, its scope
 * covers it). Exposed to outside programs (BE-5-4).
 */
export class EventFeedController {
	static plugin() {
		const service = container.resolve(EVENT_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);

		return domainPlugin({ name: 'automation-event-feed', prefix: '/events', tags: ['Automation'], guards: 'erp' }).get(
			'',
			async ({ query, erp }) => {
				const roles = erp.member.role.split(',').map((role: string) => role.trim());
				const canRead = async (permission: string) => {
					const [resource, action] = permission.split(':') as [string, string];
					if (erp.apiKeyScope && !scopeAllows(erp.apiKeyScope, resource, [action])) return false;
					return permissions.hasPermission(erp.organizationId, roles, { [resource]: [action] } as never);
				};
				return ok(await service.feed(canRead, eventFeedQuerySchema.parse(query)));
			},
			{
				erp: {},
				detail: routeDoc({
					summary: 'Read the event feed',
					exposed: 'readEventFeed',
					description:
						'Business events after the `after` cursor, ascending by id, at most `limit` (500). Only topics you may read appear (for a personal API key: within its scope). Keep `nextCursor` and send it as `after` next time. Events are kept 90 days. Retries can deliver webhooks out of order; the feed is always ordered.',
					query: eventFeedQuerySchema,
					response: feedSchema,
				}),
			},
		);
	}
}
