import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 16: organizations, membership, invitations and bootstrap. */
export const organization: TOpenApiModule = {
	name: 'organization',
	load: async () => {
		const { OrganizationBootstrapController } = await import('../../../src/app/organization/controllers/organization-bootstrap.controller');
		const { OrganizationInvitationController } = await import('../../../src/app/organization/controllers/organization-invitation.controller');
		const { OrganizationMembershipController, OrganizationController } = await import('../../../src/app/organization/controllers/organization.controller');
		return [
			OrganizationBootstrapController.plugin(),
			OrganizationInvitationController.plugin(),
			OrganizationMembershipController.plugin(),
			OrganizationController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /organizations/{organizationId}/restore',
		'post /organizations/{organizationId}/invitations/{invitationId}/resend',
		'post /organizations/{organizationId}/invitations/{invitationId}/cancel',
	],
};
