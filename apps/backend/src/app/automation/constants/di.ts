/**
 * Injection tokens for the automation module (M04: ERP events).
 */
import type { InjectionToken } from 'tsyringe';
import type { IOutboxRepository } from '../contracts/outbox.contract';
import type { OutboxService } from '../services/outbox.service';

export const OUTBOX_REPOSITORY_TOKEN: InjectionToken<IOutboxRepository> = Symbol('OUTBOX_REPOSITORY_TOKEN');

/** Token resolving to the {@link OutboxService} — the contract modules publish events through. */
export const OUTBOX_SERVICE_TOKEN: InjectionToken<OutboxService> = Symbol('OUTBOX_SERVICE_TOKEN');
