import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 21: automation (business events and webhooks, ADR-0034). */
export const automation: TOpenApiModule = {
	name: 'automation',
	load: async () => {
		const { WebhookController } = await import('../../../src/app/automation/controllers/webhook.controller');
		const { EventFeedController } = await import('../../../src/app/automation/controllers/event-feed.controller');
		const { NotificationSettingsController } = await import('../../../src/app/automation/controllers/notification-settings.controller');
		const { McpController, McpSettingsController } = await import('../../../src/app/automation/controllers/mcp.controller');
		return [WebhookController.plugin(), EventFeedController.plugin(), NotificationSettingsController.plugin(), McpSettingsController.plugin(), McpController.plugin()] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /automation/webhooks/{id}/rotate-secret',
		'post /automation/webhooks/{id}/test',
		'post /automation/webhooks/deliveries/{id}/resend',
		// JSON-RPC from an MCP client, read by the SDK transport (not a documented schema).
		'post /mcp',
	],
};
