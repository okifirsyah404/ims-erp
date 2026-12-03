import { type AssertDoc, type DocFits, requestBodyDoc, responseDoc, securityDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { container } from 'tsyringe';
import { LICENSE_API_SERVICE_TOKEN } from '../constants/di';
import {
	activateBodySchema,
	deactivateBodySchema,
	licenseReleasedSchema,
	licenseValidationSchema,
	validateBodySchema,
} from '../contracts/license-api.contract';
import type { LicenseApiService, TValidation } from '../services/license-api.service';

/** `/docs` must match what the service returns (L-18). */
export type TLicenseApiDocs = [
	AssertDoc<DocFits<TValidation, typeof licenseValidationSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<LicenseApiService['deactivate']>>, typeof licenseReleasedSchema>>,
];

/** First address of `X-Forwarded-For` (set by the reverse proxy), else none. */
function clientIp(headers: Headers): string | null {
	return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
}

/**
 * Machine license API for own applications (`/projects/api/v1/licenses`, M03 stage 2).
 * Server-to-server: no session and no ERP role; every call sends the
 * application's key as `Authorization: Bearer elk_…` and can only reach keys
 * of that application. Validate always answers 200 with `valid` and
 * `status`; activate and deactivate refuse with 403 / 404 / 409.
 */
export class LicenseApiController {
	/**
	 * @param prefix - The machine API path: `/projects/api/v1/licenses`.
	 */
	static plugin(prefix = '/projects/api/v1/licenses') {
		const service = container.resolve(LICENSE_API_SERVICE_TOKEN);
		const client = (request: Request) => service.authenticate(request.headers.get('authorization'));

		return domainPlugin({ name: `licensing-api:${prefix}`, prefix, tags: ['License API'] })
			.post(
				'/validate',
				async ({ request, body }) =>
					ok(await service.validate(await client(request), validateBodySchema.parse(body), clientIp(request.headers))),
				{
					detail: {
						summary: 'Validate a license key',
						description: 'Whether a license key may run (ok / grace = valid); with instanceId, also its seat. A refused key still answers 200 with valid=false',
						...securityDoc('licenseApiKey'),
						...requestBodyDoc(validateBodySchema),
						...responseDoc(licenseValidationSchema, { errors: [401, 429] }),
					},
				},
			)
			.post(
				'/activate',
				async ({ request, body }) =>
					ok(await service.activate(await client(request), activateBodySchema.parse(body), clientIp(request.headers))),
				{
					detail: {
						summary: 'Activate a license key for an installation',
						description:
							'Takes a seat of the key for an installation (idempotent per instanceId). 403 refused license (errors[0].params.result), 404 unknown key, 409 no seat left',
						...securityDoc('licenseApiKey'),
						...requestBodyDoc(activateBodySchema),
						...responseDoc(licenseValidationSchema, { errors: [401, 403, 404, 409, 429] }),
					},
				},
			)
			.post(
				'/deactivate',
				async ({ request, body }) =>
					ok(await service.deactivate(await client(request), deactivateBodySchema.parse(body), clientIp(request.headers))),
				{
					detail: {
						summary: 'Release the installation seat of a license key',
						description: "Releases the installation's seat. 404 unknown key or installation not activated",
						...securityDoc('licenseApiKey'),
						...requestBodyDoc(deactivateBodySchema),
						...responseDoc(licenseReleasedSchema, { errors: [401, 404, 429] }),
					},
				},
			);
	}
}
