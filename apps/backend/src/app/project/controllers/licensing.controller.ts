import type { ErpContext } from '@authorization/elysia-auth';
import { type IPermissionResolver, PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { LICENSE_API_SERVICE_TOKEN, LICENSING_SERVICE_TOKEN } from '../constants/di';
import { activationParamSchema, apiKeyBodySchema, apiKeyParamSchema, eventListQuerySchema } from '../contracts/license-api.contract';
import {
	applicationBodySchema,
	contractBodySchema,
	contractListQuerySchema,
	idParamSchema,
	keyBodySchema,
	keyParamSchema,
	reasonSchema,
} from '../contracts/licensing.contract';
import {
	licenseActivationSchema,
	licenseApiKeySchema,
	licenseApiKeyViewSchema,
	licenseApplicationSchema,
	licenseApplicationViewSchema,
	licenseContractDetailSchema,
	licenseContractSchema,
	licenseEventSchema,
	licenseIssuedApiKeySchema,
	licenseKeyViewSchema,
	licenseSummarySchema,
} from '../contracts/licensing-response.contract';
import type { LicenseApiService } from '../services/license-api.service';
import type { LicensingService, TLicenseContext } from '../services/licensing.service';

const applicationListQuerySchema = z.object({
	includeRetired: z.stringbool().default(false).describe('`true` also lists retired applications'),
});
const optionalReasonSchema = z.object({ reason: z.string().trim().max(1000).optional().describe('Why the contract is suspended; logged') }).default({});

/** `/docs` must match what the services return. */
export type TLicensingDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<LicensingService['listApplications']>>[number], typeof licenseApplicationViewSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicensingService['createApplication']>>, typeof licenseApplicationSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicensingService['list']>>['data'][number], typeof licenseContractSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicensingService['get']>>, typeof licenseContractDetailSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicensingService['summary']>>, typeof licenseSummarySchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicensingService['addKey']>>, typeof licenseKeyViewSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicenseApiService['listApiKeys']>>[number], typeof licenseApiKeyViewSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicenseApiService['issueApiKey']>>, typeof licenseIssuedApiKeySchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicenseApiService['revokeApiKey']>>, typeof licenseApiKeySchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicenseApiService['listEvents']>>['data'][number], typeof licenseEventSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicenseApiService['releaseSeat']>>, typeof licenseActivationSchema>>,
];

const CONTRACT_NOT_FOUND = 'The contract does not exist (`licensing.notFound.contract`)';
const APPLICATION_NOT_FOUND = 'The application does not exist (`licensing.notFound.application`)';
const CODE_TAKEN = 'Another live application already uses this code (`licensing.applicationCodeTaken`)';
const NOT_PERMITTED = "Better Auth refuses the acting member's role the API-key permission (`licensing.apiKey.notPermitted`)";

/**
 * REST controller for the license register (`/licenses`, M03 stage 1).
 * Reading needs `license:read` (full keys also `license:read_key`);
 * creating contracts, applications and keys `license:create`; activating,
 * suspending and reactivating `license:activate`; terminating and revoking
 * keys `license:revoke`; renewing `license:extend`. Stage 2: the machine
 * keys of own applications need `license:manage_api`; releasing a seat
 * `license:revoke`; the call log `license:read`.
 */
export class LicensingController {
	static plugin() {
		const service = container.resolve(LICENSING_SERVICE_TOKEN);
		const api = container.resolve(LICENSE_API_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const context = async (erp: ErpContext): Promise<TLicenseContext> => {
			const roles = erp.member.role.split(',').map((role) => role.trim());
			const canReadKeys = await permissions.hasPermission(erp.organizationId, roles, { license: ['read_key'] });
			return { actorUserId: erp.session.user.id, canReadKeys };
		};
		const id = (params: unknown) => idParamSchema.parse(params).id;

		return domainPlugin({ name: 'project-licenses', prefix: '/projects/licenses', tags: ['Projects'], guards: 'erp' })
			.get(
				'/applications',
				async ({ query }) => ok(await service.listApplications(applicationListQuerySchema.parse(query).includeRetired)),
				{
					erp: { permission: ['license:read'] },
					detail: routeDoc({
						summary: 'List licensable applications',
						description:
							'Lists the licensable applications, active ones by default (`includeRetired=true` adds the retired). Each carries `inUse`: whether it already has a contract or a machine key, which locks its code and source.',
						permission: ['license:read'],
						query: applicationListQuerySchema,
						response: z.array(licenseApplicationViewSchema),
					}),
				},
			)
			.post(
				'/applications',
				async ({ body, erp, status }) =>
					status(201, created(await service.createApplication(await context(erp), applicationBodySchema.parse(body)))),
				{
					erp: { permission: ['license:create'] },
					detail: routeDoc({
						summary: 'Add a licensable application',
						description:
							'Adds an application a customer can license: a third-party vendor\'s or the company\'s own (`source: own`, whose keys are generated and which may have machine API keys). The code is upper-cased and unique among live applications.',
						permission: ['license:create'],
						body: applicationBodySchema,
						response: licenseApplicationSchema,
						status: 201,
						errors: { 409: CODE_TAKEN },
					}),
				},
			)
			.put('/applications/:id', async ({ params, body }) => ok(await service.updateApplication(id(params), applicationBodySchema.parse(body))), {
				erp: { permission: ['license:create'] },
				detail: routeDoc({
					summary: 'Edit a licensable application',
					description:
						'Replaces the editable fields of an application. Once the application has a contract or a machine key its `code` and `source` can no longer change (machines and contracts refer to it by code).',
					permission: ['license:create'],
					params: idParamSchema,
					body: applicationBodySchema,
					response: licenseApplicationSchema,
					errors: {
						404: APPLICATION_NOT_FOUND,
						409: CODE_TAKEN,
						422: 'The code or source changes while the application has a contract or an API key (`licensing.applicationLocked`)',
					},
				}),
			})
			.post('/applications/:id/retire', async ({ params }) => ok(await service.setApplicationStatus(id(params), 'retired')), {
				erp: { permission: ['license:create'] },
				detail: routeDoc({
					summary: 'Retire an application',
					description: 'Sets the application to `retired`: it stays on its existing contracts but can no longer be picked for new ones. Idempotent.',
					permission: ['license:create'],
					params: idParamSchema,
					response: licenseApplicationSchema,
					errors: { 404: APPLICATION_NOT_FOUND },
				}),
			})
			.post('/applications/:id/restore', async ({ params }) => ok(await service.setApplicationStatus(id(params), 'active')), {
				erp: { permission: ['license:create'] },
				detail: routeDoc({
					summary: 'Restore a retired application',
					description: 'Sets the application back to `active` so new contracts can pick it again. Idempotent.',
					permission: ['license:create'],
					params: idParamSchema,
					response: licenseApplicationSchema,
					errors: { 404: APPLICATION_NOT_FOUND },
				}),
			})
			.get(
				'/applications/:id/api-keys',
				async ({ params, erp }) => ok(await api.listApiKeys(erp.organizationId, id(params))),
				{
					erp: { permission: ['license:manage_api'] },
					detail: routeDoc({
						summary: "List an application's machine keys",
						description:
							"Lists the machine API keys of an application with the names of who issued and revoked each. The secret is never returned. An unknown application id answers an empty list.",
						permission: ['license:manage_api'],
						params: idParamSchema,
						response: z.array(licenseApiKeyViewSchema),
						errors: {},
					}),
				},
			)
			.post(
				'/applications/:id/api-keys',
				async ({ params, body, erp, status }) =>
					status(
						201,
						created(
							await api.issueApiKey(
								{ actorUserId: erp.session.user.id, organizationId: erp.organizationId },
								id(params),
								apiKeyBodySchema.parse(body).name,
							),
						),
					),
				{
					erp: { permission: ['license:manage_api'] },
					detail: routeDoc({
						summary: 'Issue a machine key for an application',
						description:
							'Issues an `elk_…` key an own, active application uses on the machine license API. The key is created in Better Auth as the acting member. **The secret is in this response only.**',
						permission: ['license:manage_api'],
						params: idParamSchema,
						body: apiKeyBodySchema,
						response: licenseIssuedApiKeySchema,
						status: 201,
						errors: {
							404: APPLICATION_NOT_FOUND,
							403: NOT_PERMITTED,
							422: "Only the company's own, active applications get machine keys (`licensing.apiKey.ownOnly`)",
						},
					}),
				},
			)
			.post(
				'/applications/:id/api-keys/:apiKeyId/revoke',
				async ({ params, erp }) => {
					const { id: applicationId, apiKeyId } = apiKeyParamSchema.parse(params);
					return ok(await api.revokeApiKey({ actorUserId: erp.session.user.id, organizationId: erp.organizationId }, applicationId, apiKeyId));
				},
				{
					erp: { permission: ['license:manage_api'] },
					detail: routeDoc({
						summary: 'Revoke a machine key',
						description:
							'Revokes an active machine key for good: it is disabled in Better Auth as the acting member and marked `revoked`. The application can no longer call the machine API with it.',
						permission: ['license:manage_api'],
						params: apiKeyParamSchema,
						response: licenseApiKeySchema,
						errors: {
							404: 'The key does not exist on this application or is already revoked (`licensing.apiKey.notFound`)',
							403: NOT_PERMITTED,
						},
					}),
				},
			)
			.get('/events', async ({ query }) => okPaginated(await api.listEvents(eventListQuerySchema.parse(query))), {
				erp: { permission: ['license:read'] },
				detail: routeDoc({
					summary: 'List the license event log',
					description:
						'Machine API calls (validate, activate, deactivate) and staff overrides (suspend, reactivate, terminate, renew, key revoked, seat released), newest first. `contractId` narrows it to one contract.',
					permission: ['license:read'],
					query: eventListQuerySchema,
					response: licenseEventSchema,
					paginated: true,
				}),
			})
			.get('/summary', async () => ok(await service.summary()), {
				erp: { permission: ['license:read'] },
				detail: routeDoc({
					summary: 'Get the license dashboard counters',
					description:
						'Counts of active contracts ending within 30 days and already ended. Paid draft renewals are activated first (and started renewals switched over), so the counts follow the latest payments.',
					permission: ['license:read'],
					response: licenseSummarySchema,
				}),
			})
			.get('', async ({ query }) => okPaginated(await service.list(contractListQuerySchema.parse(query))), {
				erp: { permission: ['license:read'] },
				detail: routeDoc({
					summary: 'List license contracts',
					description:
						'Paginated license contracts with their application and derived timing (`isDue`, `isExpired`, `daysLeft`, grace end). `dueWithinDays` lists the active contracts ending within that many days, ended ones included. Paid draft renewals are activated first.',
					permission: ['license:read'],
					query: contractListQuerySchema,
					response: licenseContractSchema,
					paginated: true,
				}),
			})
			.get('/:id', async ({ params, erp }) => ok(await service.get(await context(erp), id(params))), {
				erp: { permission: ['license:read'] },
				detail: routeDoc({
					summary: 'Get a license contract',
					description:
						'One contract with its keys and their seats, the renewal links and its 30 latest events. Keys are masked (`masked: true`) unless the caller also holds `license:read_key`.',
					permission: ['license:read'],
					params: idParamSchema,
					response: licenseContractDetailSchema,
					errors: { 404: CONTRACT_NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) => status(201, created(await service.create(await context(erp), contractBodySchema.parse(body)))),
				{
					erp: { permission: ['license:create'] },
					detail: routeDoc({
						summary: 'Create a draft license contract',
						description:
							'Creates a `draft` contract and allocates its number. The customer must be active, the application active, the optional sales order must belong to the same customer, and the end date may not precede the start date.',
						permission: ['license:create'],
						body: contractBodySchema,
						response: licenseContractSchema,
						status: 201,
						errors: {
							422: 'The customer is missing or inactive, the application is missing or retired, the order is missing or another customer\'s, or the end date is before the start date (`licensing.contract.*`)',
						},
					}),
				},
			)
			.put('/:id', async ({ params, body }) => ok(await service.update(id(params), contractBodySchema.parse(body))), {
				erp: { permission: ['license:create'] },
				detail: routeDoc({
					summary: 'Edit a draft license contract',
					description: 'Replaces the editable fields of a `draft` contract; the same reference checks as creating apply. A retired application may stay on a draft that already had it.',
					permission: ['license:create'],
					params: idParamSchema,
					body: contractBodySchema,
					response: licenseContractSchema,
					errors: {
						404: CONTRACT_NOT_FOUND,
						422: 'The contract is not a draft (`licensing.state.edit`), or a customer, application, order or date check failed (`licensing.contract.*`)',
					},
				}),
			})
			.post('/:id/activate', async ({ params, erp }) => ok(await service.activate(await context(erp), id(params))), {
				erp: { permission: ['license:activate'] },
				detail: routeDoc({
					summary: 'Activate a draft license contract',
					description:
						'`draft` → `active` and registers the contract in the document registry. A renewal whose period has started marks the contract it renews `renewed` and takes over its keys; one that starts later logs the scheduled switch-over.',
					permission: ['license:activate'],
					params: idParamSchema,
					response: licenseContractSchema,
					errors: {
						404: CONTRACT_NOT_FOUND,
						422: 'The contract is not a draft (`licensing.state.activate`) or has no start date (`licensing.contract.startRequired`)',
					},
				}),
			})
			.post(
				'/:id/suspend',
				async ({ params, body, erp }) => ok(await service.suspend(await context(erp), id(params), optionalReasonSchema.parse(body ?? {}).reason ?? null)),
				{
					erp: { permission: ['license:activate'] },
					detail: routeDoc({
						summary: 'Suspend an active license contract',
						description:
							'`active` → `suspended`; the keys stop validating. The optional reason is written to the event log together with the acting user.',
						permission: ['license:activate'],
						params: idParamSchema,
						body: optionalReasonSchema,
						bodyOptional: true,
						response: licenseContractSchema,
						errors: { 404: CONTRACT_NOT_FOUND, 422: 'Only an active contract can be suspended (`licensing.state.suspend`)' },
					}),
				},
			)
			.post('/:id/reactivate', async ({ params, erp }) => ok(await service.reactivate(await context(erp), id(params))), {
				erp: { permission: ['license:activate'] },
				detail: routeDoc({
					summary: 'Reactivate a suspended license contract',
					description: '`suspended` → `active`; written to the event log with the acting user.',
					permission: ['license:activate'],
					params: idParamSchema,
					response: licenseContractSchema,
					errors: { 404: CONTRACT_NOT_FOUND, 422: 'Only a suspended contract can be reactivated (`licensing.state.reactivate`)' },
				}),
			})
			.post(
				'/:id/terminate',
				async ({ params, body, erp }) => ok(await service.terminate(await context(erp), id(params), reasonSchema.parse(body).reason)),
				{
					erp: { permission: ['license:revoke'] },
					detail: routeDoc({
						summary: 'Terminate a license contract',
						description:
							'`draft`, `active` or `suspended` → `terminated` with a mandatory reason, which is logged. The contract\'s registry document is voided. Termination is final.',
						permission: ['license:revoke'],
						params: idParamSchema,
						body: reasonSchema,
						response: licenseContractSchema,
						errors: { 404: CONTRACT_NOT_FOUND, 422: 'The contract is already terminated or renewed (`licensing.state.terminate`)' },
					}),
				},
			)
			.post('/:id/renew', async ({ params, erp, status }) => status(201, created(await service.renew(await context(erp), id(params)))), {
				erp: { permission: ['license:extend'] },
				detail: routeDoc({
					summary: 'Draft the renewal of a license contract',
					description:
						'Creates a `draft` contract for the next period with the same terms (the period starts the day after the current end and lasts the same number of calendar months; a perpetual contract renews from today for a year). It is billed through a new quotation / sales order. A contract can have one open renewal.',
					permission: ['license:extend'],
					params: idParamSchema,
					response: licenseContractSchema,
					status: 201,
					errors: { 404: CONTRACT_NOT_FOUND, 422: 'Only an active contract without an open renewal can be renewed (`licensing.state.renew`)' },
				}),
			})
			.post(
				'/:id/keys',
				async ({ params, body, erp, status }) =>
					status(201, created(await service.addKey(await context(erp), id(params), keyBodySchema.parse(body)))),
				{
					erp: { permission: ['license:create'] },
					detail: routeDoc({
						summary: 'Add a license key to a contract',
						description:
							'Adds a key to a `draft`, `active` or `suspended` contract. A third-party application needs the vendor\'s key typed in; an own application generates one when `licenseKey` is empty. `expiresOn` defaults to the contract end.',
						permission: ['license:create'],
						params: idParamSchema,
						body: keyBodySchema,
						response: licenseKeyViewSchema,
						status: 201,
						errors: {
							404: CONTRACT_NOT_FOUND,
							409: 'This key value is already registered (`licensing.key.taken`)',
							422: 'The contract is terminated or renewed (`licensing.state.keys`), or a third-party application got no key (`licensing.key.required`)',
						},
					}),
				},
			)
			.post(
				'/:id/activations/:activationId/release',
				async ({ params, erp }) => {
					const { id: contractId, activationId } = activationParamSchema.parse(params);
					return ok(await api.releaseSeat(erp.session.user.id, contractId, activationId));
				},
				{
					erp: { permission: ['license:revoke'] },
					detail: routeDoc({
						summary: "Release an installation's seat",
						description:
							'Frees the seat of one installation (for example a replaced device) so another can activate. The activation must belong to a live key of the contract. Logged as a `deactivated` event with the acting user.',
						permission: ['license:revoke'],
						params: activationParamSchema,
						response: licenseActivationSchema,
						errors: {
							404: 'The contract does not exist (`licensing.notFound.contract`), or the activation is not on this contract or already released (`licensing.activationNotFound`)',
						},
					}),
				},
			)
			.post(
				'/:id/keys/:keyId/revoke',
				async ({ params, body, erp }) => {
					const { id: contractId, keyId } = keyParamSchema.parse(params);
					return ok(await service.revokeKey(await context(erp), contractId, keyId, reasonSchema.parse(body).reason));
				},
				{
					erp: { permission: ['license:revoke'] },
					detail: routeDoc({
						summary: 'Revoke a license key',
						description:
							'Revokes a key with a mandatory reason: it no longer validates or activates. Logged as a `key_revoked` event with the acting user.',
						permission: ['license:revoke'],
						params: keyParamSchema,
						body: reasonSchema,
						response: licenseKeyViewSchema,
						errors: { 404: 'The contract (`licensing.notFound.contract`) or the key (`licensing.notFound.key`) does not exist' },
					}),
				},
			);
	}
}
