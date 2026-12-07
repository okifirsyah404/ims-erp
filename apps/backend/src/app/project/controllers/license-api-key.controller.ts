import { requireStaff } from '@authorization/require-staff';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { LICENSE_API_SERVICE_TOKEN } from '../constants/di';
import { licenseApiKeySchema, licenseIssuedApiKeySchema } from '../contracts/licensing-response.contract';
import type { LicenseApiService } from '../services/license-api.service';

/** `/docs` must match what the service returns. */
export type TLicenseApiKeyDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<LicenseApiService['issueApiKey']>>, typeof licenseIssuedApiKeySchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicenseApiService['revokeApiKeyByAuthId']>>, typeof licenseApiKeySchema>>,
];

const issueBodySchema = z.object({
	applicationId: z.uuid().describe('Own, active licence application the key is for'),
	name: z.string().trim().min(1).max(100).describe('Key name, e.g. "Pilot server"'),
});
const authKeyParamSchema = z.object({ apiKeyId: z.string().min(1).max(64).describe('API key id (`auth.apikeys.id`), as listed by `GET /integrations/api-keys`') });

const NOT_PERMITTED = "Better Auth refuses the acting member's role the API-key permission (`licensing.apiKey.notPermitted`)";
const GUARD = { permission: ['integration:manage'], session: 'required', policy: requireStaff } as const;

/**
 * Licence machine keys in the single keys table (ADR-0034, BE-5-3, WA-4-1).
 *
 * @remarks
 * Same logic as before (M03 stage 2): an own, active application gets an
 * `elk_…` key created in Better Auth as the acting member, with a
 * `project.license_api_keys` row; revoking disables both. Only the URLs moved
 * under `/integrations/api-keys/licensing` and the grant is now
 * `integration:manage`. Listing is `GET /integrations/api-keys`.
 */
export class LicenseApiKeyController {
	static plugin() {
		const api = container.resolve(LICENSE_API_SERVICE_TOKEN);

		return domainPlugin({ name: 'integrations-api-keys-licensing', prefix: '/integrations/api-keys/licensing', tags: ['Projects'], guards: 'erp' })
			.post(
				'',
				async ({ body, erp, status }) => {
					const input = issueBodySchema.parse(body);
					return status(
						201,
						created(await api.issueApiKey({ actorUserId: erp.session.user.id, organizationId: erp.organizationId }, input.applicationId, input.name)),
					);
				},
				{
					erp: GUARD,
					detail: routeDoc({
						summary: 'Issue a licence machine key',
						description:
							'Issues an `elk_…` key an own, active application uses on the machine license API. The key is created in Better Auth as the acting member. **The secret is in this response only.**',
						permission: ['integration:manage'],
						body: issueBodySchema,
						response: licenseIssuedApiKeySchema,
						status: 201,
						errors: {
							404: 'The application does not exist (`licensing.notFound.application`)',
							403: NOT_PERMITTED,
							422: "Only the company's own, active applications get machine keys (`licensing.apiKey.ownOnly`)",
						},
					}),
				},
			)
			.post(
				'/:apiKeyId/revoke',
				async ({ params, erp }) =>
					ok(await api.revokeApiKeyByAuthId({ actorUserId: erp.session.user.id, organizationId: erp.organizationId }, authKeyParamSchema.parse(params).apiKeyId)),
				{
					erp: GUARD,
					detail: routeDoc({
						summary: 'Revoke a licence machine key',
						description:
							'Revokes an active licence key for good: it is disabled in Better Auth as the acting member and its licensing row is marked `revoked`. The application can no longer call the machine API with it.',
						permission: ['integration:manage'],
						params: authKeyParamSchema,
						response: licenseApiKeySchema,
						errors: {
							404: 'No active licence key with this id (`licensing.apiKey.notFound`)',
							403: NOT_PERMITTED,
						},
					}),
				},
			);
	}
}
