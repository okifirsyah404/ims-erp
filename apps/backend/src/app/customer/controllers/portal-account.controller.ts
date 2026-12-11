import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, noContent, ok } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { PORTAL_ACCOUNT_SERVICE_TOKEN } from '../constants/di';
import { customerNothingSchema, portalAccountViewSchema } from '../contracts/customer-response.contract';
import {
	inviteCustomerPortalSchema,
	portalAccountIdParamSchema,
	portalAccountQuerySchema,
	type TPortalAccountView,
} from '../contracts/portal-account.contract';

/** `/docs` must match what the service returns. */
export type TPortalAccountDocs = [AssertDoc<DocFits<TPortalAccountView, typeof portalAccountViewSchema>>];

const NOT_CONFIGURED = 'The customer portal URL (`WEB_CUSTOMER_PORTAL_URL`) is not configured, so no link can be sent (`portal.notConfigured`)';
const ACCOUNT_NOT_FOUND = 'No portal login for that person (`portal.accountNotFound`)';

/**
 * Staff side of the customer portal logins (`/admin/customers/portal-accounts`,
 * ERP-0022): see a company's (or an individual's) logins, invite one, resend
 * the password link, revoke it. Permission `portal_account:read | invite |
 * revoke`. A login is the person's `customer.customers` row, so `:id` is the
 * person id.
 */
export class PortalAccountController {
	static plugin() {
		const service = container.resolve(PORTAL_ACCOUNT_SERVICE_TOKEN);
		const id = (params: unknown) => portalAccountIdParamSchema.parse(params).id;

		return domainPlugin({
			name: 'customer-portal-accounts',
			prefix: '/admin/customers/portal-accounts',
			tags: ['Customer portal'],
			guards: 'erp',
		})
			.get('', async ({ query }) => ok(await service.listForScope(portalAccountQuerySchema.parse(query))), {
				erp: { permission: ['portal_account:read'] },
				detail: routeDoc({
					summary: 'List the portal logins of a customer',
					description:
						"The live portal logins of one company (`companyId`) or of one individual customer (`customerId`); one of the two is required. Each entry shows the person's role, status, whether a password was set and the last sign-in.",
					permission: ['portal_account:read'],
					query: portalAccountQuerySchema,
					response: z.array(portalAccountViewSchema),
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) =>
					status(201, created(await service.invite(erp.session.user.id, inviteCustomerPortalSchema.parse(body)))),
				{
					erp: { permission: ['portal_account:invite'] },
					detail: routeDoc({
						summary: 'Invite a person to the customer portal',
						description:
							'Gives one person a portal login with a role. With `customerId` the existing active person keeps their own account (reactivated if it was revoked) and a "set your password" link is emailed (valid 3 days). With only `companyId` a new contact is created under that active company through the staff customer create path: a new account with a generated username and the default password, credentials emailed. Role `owner` moves the ownership of the company to the person. A staff email is refused.',
						permission: ['portal_account:invite'],
						body: inviteCustomerPortalSchema,
						response: portalAccountViewSchema,
						status: 201,
						errors: {
							409: 'The person already has an active portal login (`portal.accountExists`), or the email belongs to a staff login or another account (`portal.emailTaken`)',
							422: 'The person or company is missing or inactive (`portal.customerUnavailable`), or the person belongs to another company than `companyId` (`portal.contactUnavailable`)',
							503: NOT_CONFIGURED,
						},
					}),
				},
			)
			.post('/:id/resend', async ({ params }) => ok(await service.resend(id(params))), {
				erp: { permission: ['portal_account:invite'] },
				detail: routeDoc({
					summary: 'Resend the portal password link',
					description:
						'Emails a fresh "set your password" link (valid 3 days) to the account of the person. Earlier links stay valid until they expire. No body.',
					permission: ['portal_account:invite'],
					params: portalAccountIdParamSchema,
					response: portalAccountViewSchema,
					errors: { 404: ACCOUNT_NOT_FOUND, 503: NOT_CONFIGURED },
				}),
			})
			.post(
				'/:id/revoke',
				async ({ params }) => {
					await service.revoke(id(params));
					return noContent();
				},
				{
					erp: { permission: ['portal_account:revoke'] },
					detail: routeDoc({
						summary: 'Revoke a portal login',
						description:
							'Sets the login to `revoked` and ends every session of its account. The account, the person, the company and its documents stay. No body.',
						permission: ['portal_account:revoke'],
						params: portalAccountIdParamSchema,
						response: customerNothingSchema,
						errors: { 404: ACCOUNT_NOT_FOUND },
					}),
				},
			);
	}
}
