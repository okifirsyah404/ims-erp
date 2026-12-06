import type { DependencyContainer } from 'tsyringe';
import { OUTBOX_REPOSITORY_TOKEN, OUTBOX_SERVICE_TOKEN } from './constants/di';
import { OutboxRepository } from './repositories/outbox.repository';
import { OutboxService } from './services/outbox.service';

export * from './constants/di';

/**
 * Registers the automation module (M04: the outbox of ERP events).
 * Registered before the modules that publish events.
 *
 * @param container - The tsyringe container to populate
 */
export function registerAutomation(container: DependencyContainer): void {
	container.register(OUTBOX_REPOSITORY_TOKEN, { useClass: OutboxRepository });
	container.register(OUTBOX_SERVICE_TOKEN, { useClass: OutboxService });
}
