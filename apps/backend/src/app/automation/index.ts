/**
 * Public entry point of the automation module (ADR-0034: business events,
 * webhooks and deliveries). `src/app/app.ts` mounts `.use(automationModule())`.
 */
import Elysia from 'elysia';

import { EventFeedController } from './controllers/event-feed.controller';
import { WebhookController } from './controllers/webhook.controller';
import { NotificationSettingsController } from './controllers/notification-settings.controller';
import { McpController, McpSettingsController } from './controllers/mcp.controller';

export { registerAutomation } from './container';
export { registerEventRetentionSchedule, startEventRetentionWorker } from './queues/event-retention.queue';
export { startWebhookDeliveryWorker } from './queues/webhook-delivery.worker';

/** Elysia instance mounting every automation controller, in route order. */
export function automationModule() {
	return new Elysia({ name: 'automation' }).use(WebhookController.plugin()).use(EventFeedController.plugin())
		.use(NotificationSettingsController.plugin())
		.use(McpSettingsController.plugin())
		.use(McpController.plugin());
}
