import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { ok } from '@http/response';
import { documentImageFrom } from '@providers/s3/document-image';
import { container } from 'tsyringe';
import { COMPANY_SERVICE_TOKEN } from '../constants/di';
import {
	companyImageParamsSchema,
	companyProfilePatchSchema,
	companySettingInputSchema,
	companySettingParamsSchema,
	type TCompanyBranding,
	type TCompanyImageKind,
	type TCompanyProfileView,
	type TCompanySettingView,
} from '../contracts/company.contract';
import {
	companyBrandingSchema,
	companyProfileOrNullSchema,
	companyProfileViewSchema,
	companySettingSchema,
} from '../contracts/company-response.contract';

const imageKind = (params: unknown): TCompanyImageKind => companyImageParamsSchema.parse(params).kind;

/** Drift guard: every documented response must be the shape the service returns. */
export type TCompanyDocs = [
	AssertDoc<DocFits<TCompanyProfileView | null, typeof companyProfileOrNullSchema>>,
	AssertDoc<DocFits<TCompanyProfileView, typeof companyProfileViewSchema>>,
	AssertDoc<DocFits<TCompanyBranding, typeof companyBrandingSchema>>,
	AssertDoc<DocFits<TCompanySettingView, typeof companySettingSchema>>,
];

/**
 * REST controller for the company profile (`/companies/profile`).
 *
 * @remarks
 * Any organization member may read it, because every printed document needs
 * the letterhead. Saving needs `company:update`. Invoice bank accounts are not
 * served here: they live in `finance` (`/finance/cash-banks/accounts`).
 */
export class CompanyController {
	static plugin() {
		const service = container.resolve(COMPANY_SERVICE_TOKEN);

		return domainPlugin({
			name: 'company',
			prefix: '/companies',
			tags: ['Company'],
			guards: 'erp',
		})
			.get('/branding', async () => ok(await service.getBranding()), {
				detail: routeDoc({
					summary: 'Get the public company branding',
					description:
						'**Public: no credential, no organization header.** This route does not opt in to the ERP guard, so it answers without a session. ' +
						'It serves only what the login page needs: the display name (`tradingName`, else `legalName`) and a short-lived inline URL of the onboarding image. ' +
						'Legal, tax and contact data are never part of it. Before the profile is first saved both fields are `null`.',
					response: companyBrandingSchema,
				}),
			})
			.get('/profile', async () => ok(await service.get()), {
				erp: { permission: [] },
				detail: routeDoc({
					summary: 'Get the company profile',
					description:
						'Returns the single company-wide profile (letterhead data, signatory, default quotation/invoice/warranty terms) with short-lived inline URLs of the logo, signature and onboarding images. ' +
						'`data` is `null` until the profile is first saved. Any organization member may read it, because every printed document needs the letterhead; no specific permission is required.',
					permission: [],
					response: companyProfileOrNullSchema,
				}),
			})
			.put(
				'/profile',
				async ({ body, erp }) =>
					ok(await service.save(companyProfilePatchSchema.parse(body), erp.session.user.id)),
				{
					erp: { permission: ['company:update'] },
					detail: routeDoc({
						summary: 'Save the company profile',
						description:
							'Creates the profile on the first call and updates it afterwards. Omitted fields keep their stored value; a text field sent as `null` or empty is cleared. ' +
							'The profile, its primary address (`addressLine`, `postalCode`) and its contacts (`phone`, `email`, `website`) are written in one transaction, and the profile cache is invalidated. ' +
							'The first save must carry `legalName` and `documentCode`. Images are not set here: use `PUT /companies/profile/{kind}`.',
						permission: ['company:update'],
						body: companyProfilePatchSchema,
						response: companyProfileViewSchema,
						errors: { 422: 'The first save lacks `legalName` or `documentCode` (`company.profileRequired`)' },
					}),
				},
			)
			.put(
				'/profile/:kind',
				async ({ params, body }) =>
					ok(await service.setImage(imageKind(params), documentImageFrom(body))),
				{
					erp: { permission: ['company:update'] },
					detail: routeDoc({
						summary: 'Upload a company profile image',
						description:
							'Replaces the letterhead logo, the signature or the login-page onboarding image (`kind`). The multipart field `file` is any image the server can decode, up to 2 MB; it is converted to WebP and stored under a new key, so documents already printed keep their picture. ' +
							'Returns the whole profile with the new inline URL. The profile must already exist.',
						permission: ['company:update'],
						params: companyImageParamsSchema,
						upload: { field: 'file', description: 'Image file (PNG, JPG, WebP, HEIC, ...), at most 2 MB' },
						response: companyProfileViewSchema,
						errors: {
							422: 'The profile was not saved yet (`company.profileRequired`), or `file` is missing, empty, over 2 MB or not a decodable image (`common.imageInvalid`)',
						},
					}),
				},
			)
			.delete(
				'/profile/:kind',
				async ({ params }) => ok(await service.setImage(imageKind(params), null)),
				{
					erp: { permission: ['company:update'] },
					detail: routeDoc({
						summary: 'Remove a company profile image',
						description:
							'Clears the logo, signature or onboarding image (`kind`) of the profile; the stored object is kept so documents already printed still show it. Returns the whole profile.',
						permission: ['company:update'],
						params: companyImageParamsSchema,
						response: companyProfileViewSchema,
						errors: { 422: 'The profile was not saved yet (`company.profileRequired`)' },
					}),
				},
			)
			.get('/settings', async () => ok(await service.listSettings()), {
				erp: { permission: ['company:read'] },
				detail: routeDoc({
					summary: 'List the company settings',
					description:
						'Returns every company-wide setting as group, key, declared type and the value as text. Settings flagged secret are never part of this contract. The list is not paginated.',
					permission: ['company:read'],
					response: companySettingSchema.array(),
				}),
			})
			.put(
				'/settings/:group/:key',
				async ({ params, body, erp }) => {
					const { group, key } = companySettingParamsSchema.parse(params);
					return ok(
						await service.upsertSetting(
							group,
							key,
							companySettingInputSchema.parse(body),
							erp.session.user.id,
						),
					);
				},
				{
					erp: { permission: ['company:update'] },
					detail: routeDoc({
						summary: 'Create or replace a company setting',
						description:
							'Upserts the setting identified by `group` and `key` with the given type and value. The text is checked against `valueType` before it is stored; `value: null` clears the value but keeps the row. Settings written here are never secret.',
						permission: ['company:update'],
						params: companySettingParamsSchema,
						body: companySettingInputSchema,
						response: companySettingSchema,
						errors: { 422: 'The `value` is not a valid `valueType` (`company.settingInvalid`)' },
					}),
				},
			);
	}
}
