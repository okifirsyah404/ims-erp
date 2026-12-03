import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 20a: the signed-in user inbox. */
export const notification: TOpenApiModule = {
	name: 'notification',
	load: async () => {
		const { NotificationController } = await import('../../../src/app/notification/controllers/notification.controller');
		return [
			NotificationController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: ['patch /notifications/{id}/read', 'post /notifications/read-all'],
};
