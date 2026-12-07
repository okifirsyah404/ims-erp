import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import type { ErpContext } from '@authorization/elysia-auth';
import { PERMISSION_RESOLVER_TOKEN, type IPermissionResolver } from '@authorization/permission-resolver';
import { requireStaff } from '@authorization/require-staff';
import { container } from 'tsyringe';
import { z } from 'zod';
import { API_KEY_SERVICE_TOKEN } from '../constants/di';
import {
	apiKeyIdParamSchema,
	apiKeyListQuerySchema,
	apiKeyScopeSchema,
	apiKeyViewSchema,
	createdApiKeySchema,
	createPersonalKeySchema,
} from '../contracts/api-key.contract';
import type { ApiKeyService, TApiKeyActor } from '../services/api-key.service';

/** Drift guards: the documented `data` schemas must equal what the service returns. */
export type TApiKeyDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<ApiKeyService['list']>>['data'][number], typeof apiKeyViewSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<ApiKeyService['createPersonal']>>, typeof createdApiKeySchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<ApiKeyService['revoke']>>, typeof apiKeyViewSchema>>,
];

const scopeOptionsSchema = z.object({
	granted: apiKeyScopeSchema.describe('Every permission you hold now; a scope may only pick from these'),
	defaultScope: apiKeyScopeSchema.describe('Your read permissions, used when a key is created without a scope'),
});

/** Every route needs a signed-in staff member: a key never manages keys. */
const GUARD = { session: 'required', policy: requireStaff } as const;

/**
 * API keys (`/integrations/api-keys`, ADR-0034, BE-5-3, web-admin WA-4-1).
 *
 * @remarks
 * Open to every staff member for their own personal keys;
 * `integration:manage` adds every key (personal and machine) to the list and
 * lets the holder revoke any. Licence keys are created and revoked by the
 * licensing routes under `/integrations/api-keys/licensing`.
 */
export class ApiKeyController {
	static plugin() {
		const service = container.resolve(API_KEY_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);

		const actorOf = async (erp: ErpContext): Promise<TApiKeyActor> => ({
			userId: erp.session.user.id,
			roles: erp.member.role,
			canManage: await permissions.hasPermission(
				erp.organizationId,
				erp.member.role.split(',').map((role) => role.trim()),
				{ integration: ['manage'] } as never,
			),
		});

		return domainPlugin({ name: 'integrations-api-keys', prefix: '/integrations/api-keys', tags: ['Users'], guards: 'erp' })
			.get('', async ({ query, erp }) => okPaginated(await service.list(await actorOf(erp), apiKeyListQuerySchema.parse(query))), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'List API keys',
					description:
						'One table of keys, newest first. A staff member sees their own personal keys; a holder of `integration:manage` sees every key: personal, website and licence. The secret is never returned, only its first characters (`start`).',
					query: apiKeyListQuerySchema,
					response: apiKeyViewSchema,
					paginated: true,
				}),
			})
			.get('/scope-options', async ({ erp }) => ok(service.scopeOptions(await actorOf(erp))), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'Permissions a new key may use',
					description: 'Your current permissions (a key scope may only pick from them) and the default scope, all your read permissions.',
					response: scopeOptionsSchema,
				}),
			})
			.post(
				'',
				async ({ body, erp, set }) => {
					set.status = 201;
					return created(await service.createPersonal(await actorOf(erp), createPersonalKeySchema.parse(body)));
				},
				{
					erp: GUARD,
					detail: routeDoc({
						summary: 'Create a personal API key',
						description:
							'Creates a key for **you** (prefix `epk_`). It acts as you, with your permissions read live on every request, cut down to the scope (default: all your read permissions). Expiry is null ("Never") or a future moment. Send it as `Authorization: Bearer epk_…`. The plaintext is in the response once. At most 10 active personal keys.',
						body: createPersonalKeySchema,
						response: createdApiKeySchema,
						status: 201,
						errors: {
							409: 'You already have 10 active personal keys (`apiKey.limitReached`)',
							422: 'A scope action you do not hold (`apiKey.scopeNotAllowed`) or a past expiry (`apiKey.expiryInPast`)',
						},
					}),
				},
			)
			.post('/:id/revoke', async ({ params, erp }) => ok(await service.revoke(await actorOf(erp), apiKeyIdParamSchema.parse(params).id)), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'Revoke an API key',
					description:
						'Disables a key for good: your own personal key, or with `integration:manage` any personal or website key. A licence key is revoked from `/integrations/api-keys/licensing/{id}/revoke`.',
					params: apiKeyIdParamSchema,
					response: apiKeyViewSchema,
					errors: {
						404: 'No such key, or not yours (`apiKey.notFound`)',
						409: 'Already revoked (`apiKey.alreadyRevoked`)',
						422: 'A licence key (`apiKey.useLicensingRoute`)',
					},
				}),
			});
	}
}
