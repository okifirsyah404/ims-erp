import { appConfig } from '@config/providers/config';
import { EXPORTED_USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { DependencyContainer } from 'tsyringe';
import { LivePermissionCheck } from './adapters/permission-check';
import { FetchWebhookHttpClient } from './adapters/webhook-http';
import {
	AUTOMATION_SETTINGS_REPOSITORY_TOKEN,
	AUTOMATION_SETTINGS_SERVICE_TOKEN,
	DELIVERY_DISPATCHER_TOKEN,
	EXPOSED_API_SERVICE_TOKEN,
	EVENT_REPOSITORY_TOKEN,
	EVENT_SERVICE_TOKEN,
	PERMISSION_CHECK_TOKEN,
	WEBHOOK_FANOUT_TOKEN,
	WEBHOOK_HTTP_CLIENT_TOKEN,
	WEBHOOK_REPOSITORY_TOKEN,
	WEBHOOK_SERVICE_TOKEN,
} from './constants/di';
import { assertTopicPermissions } from './contracts/event.contract';
import { BullDeliveryDispatcher } from './queues/webhook-delivery.queue';
import { EventRepository } from './repositories/event.repository';
import { WebhookRepository } from './repositories/webhook.repository';
import { EventService } from './services/event.service';
import { AutomationSettingsRepository } from './repositories/automation-settings.repository';
import { AutomationSettingsService } from './services/automation-settings.service';
import { ExposedApiService } from './services/exposed-api.service';
import { WebhookService } from './services/webhook.service';

export * from './constants/di';

/**
 * Registers the automation module (ADR-0034: business events and webhooks).
 * Registered before the modules that publish events. Fails fast when a topic
 * maps to a permission the catalog does not know.
 *
 * @param container - The tsyringe container to populate
 */
export function registerAutomation(container: DependencyContainer): void {
	assertTopicPermissions();
	container.register(EVENT_REPOSITORY_TOKEN, { useClass: EventRepository });
	container.register(WEBHOOK_REPOSITORY_TOKEN, { useClass: WebhookRepository });
	container.register(DELIVERY_DISPATCHER_TOKEN, { useValue: new BullDeliveryDispatcher() });
	container.register(PERMISSION_CHECK_TOKEN, { useValue: new LivePermissionCheck() });
	container.register(WEBHOOK_HTTP_CLIENT_TOKEN, { useValue: new FetchWebhookHttpClient() });
	container.register(WEBHOOK_SERVICE_TOKEN, {
		useFactory: (c) =>
			new WebhookService(
				c.resolve(WEBHOOK_REPOSITORY_TOKEN),
				c.resolve(EVENT_REPOSITORY_TOKEN),
				c.resolve(DELIVERY_DISPATCHER_TOKEN),
				c.resolve(PERMISSION_CHECK_TOKEN),
				c.resolve(WEBHOOK_HTTP_CLIENT_TOKEN),
				// Signing secrets are encrypted with APP_KEY (`app.key`).
				{ secretKey: appConfig.app.key ?? null, allowPrivateTargets: appConfig.webhooks.allowPrivateTargets },
				// Creator names come from the user module contract (resolved lazily: `user` registers later).
				async (ids) => {
					const found = await c.resolve(EXPORTED_USER_SERVICE_TOKEN).summaries(ids);
					return new Map([...found].map(([id, summary]) => [id, summary.name]));
				},
			),
	});
	container.register(WEBHOOK_FANOUT_TOKEN, { useFactory: (c) => c.resolve(WEBHOOK_SERVICE_TOKEN) });
	container.register(AUTOMATION_SETTINGS_REPOSITORY_TOKEN, { useClass: AutomationSettingsRepository });
	container.register(AUTOMATION_SETTINGS_SERVICE_TOKEN, { useClass: AutomationSettingsService });
	container.register(EVENT_SERVICE_TOKEN, { useClass: EventService });
	// One instance: it caches the filtered document for the process lifetime.
	container.register(EXPOSED_API_SERVICE_TOKEN, { useValue: new ExposedApiService() });
}
