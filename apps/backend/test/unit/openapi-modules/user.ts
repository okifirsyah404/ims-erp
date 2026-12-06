import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 15: users, user administration, invitations and username check. */
export const user: TOpenApiModule = {
	name: 'user',
	load: async () => {
		const { UserController } = await import('../../../src/app/user/controllers/user.controller');
		const { UserAdminController } = await import('../../../src/app/user/controllers/user-admin.controller');
		const { ApiKeyController } = await import('../../../src/app/user/controllers/api-key.controller');
		const { InvitationController, InvitationClaimController, UsernameCheckController } = await import('../../../src/app/user/controllers/invitation.controller');
		return [
			UserController.plugin(),
			UserAdminController.plugin(),
			ApiKeyController.plugin(),
			InvitationController.plugin(),
			InvitationClaimController.plugin(),
			UsernameCheckController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /users/{userId}/unban',
		'post /users/{userId}/restore',
		'post /admin/users/{userId}/deactivate',
		'post /admin/users/{userId}/restore',
		'post /admin/invitations/{invitationId}/resend',
		'post /admin/invitations/{invitationId}/cancel',
		'post /integrations/api-keys/{id}/revoke',
	],
};
