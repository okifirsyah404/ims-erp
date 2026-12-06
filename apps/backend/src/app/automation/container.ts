import type { DependencyContainer } from 'tsyringe';
import { EVENT_REPOSITORY_TOKEN, EVENT_SERVICE_TOKEN } from './constants/di';
import { assertTopicPermissions } from './contracts/event.contract';
import { EventRepository } from './repositories/event.repository';
import { EventService } from './services/event.service';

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
	container.register(EVENT_SERVICE_TOKEN, { useClass: EventService });
}
