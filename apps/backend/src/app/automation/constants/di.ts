/**
 * Injection tokens for the automation module (ADR-0034: business events,
 * webhooks, deliveries).
 */
import type { InjectionToken } from 'tsyringe';
import type { IEventRepository } from '../contracts/event.contract';
import type { EventService } from '../services/event.service';

export const EVENT_REPOSITORY_TOKEN: InjectionToken<IEventRepository> = Symbol('EVENT_REPOSITORY_TOKEN');

/** Token resolving to the {@link EventService}: the contract modules publish business events through. */
export const EVENT_SERVICE_TOKEN: InjectionToken<EventService> = Symbol('EVENT_SERVICE_TOKEN');
