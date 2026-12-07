/**
 * Injection tokens for the automation module (ADR-0034: business events,
 * webhooks, deliveries).
 */
import type { InjectionToken } from 'tsyringe';
import type { IEventRepository } from '../contracts/event.contract';
import type { IDeliveryDispatcher, IPermissionCheck, IWebhookHttpClient, IWebhookRepository } from '../contracts/webhook.contract';
import type { EventService, IWebhookFanOut } from '../services/event.service';
import type { WebhookService } from '../services/webhook.service';
import type { IAutomationSettingsRepository } from '../repositories/automation-settings.repository';
import type { AutomationSettingsService } from '../services/automation-settings.service';
import type { ExposedApiService } from '../services/exposed-api.service';

export const EVENT_REPOSITORY_TOKEN: InjectionToken<IEventRepository> = Symbol('EVENT_REPOSITORY_TOKEN');

/** Token resolving to the {@link EventService}: the contract modules publish business events through. */
export const EVENT_SERVICE_TOKEN: InjectionToken<EventService> = Symbol('EVENT_SERVICE_TOKEN');

export const WEBHOOK_REPOSITORY_TOKEN: InjectionToken<IWebhookRepository> = Symbol('WEBHOOK_REPOSITORY_TOKEN');
export const WEBHOOK_SERVICE_TOKEN: InjectionToken<WebhookService> = Symbol('WEBHOOK_SERVICE_TOKEN');
export const WEBHOOK_FANOUT_TOKEN: InjectionToken<IWebhookFanOut> = Symbol('WEBHOOK_FANOUT_TOKEN');
export const DELIVERY_DISPATCHER_TOKEN: InjectionToken<IDeliveryDispatcher> = Symbol('DELIVERY_DISPATCHER_TOKEN');
export const PERMISSION_CHECK_TOKEN: InjectionToken<IPermissionCheck> = Symbol('PERMISSION_CHECK_TOKEN');
export const WEBHOOK_HTTP_CLIENT_TOKEN: InjectionToken<IWebhookHttpClient> = Symbol('WEBHOOK_HTTP_CLIENT_TOKEN');

export const AUTOMATION_SETTINGS_REPOSITORY_TOKEN: InjectionToken<IAutomationSettingsRepository> = Symbol('AUTOMATION_SETTINGS_REPOSITORY_TOKEN');
/** Customer email and MCP switches (ADR-0034, DB-5-3); read by the notification module. */
export const AUTOMATION_SETTINGS_SERVICE_TOKEN: InjectionToken<AutomationSettingsService> = Symbol('AUTOMATION_SETTINGS_SERVICE_TOKEN');
/** The exposed operations: filtered API document and MCP tools (ADR-0034, BE-5-4). */
export const EXPOSED_API_SERVICE_TOKEN: InjectionToken<ExposedApiService> = Symbol('EXPOSED_API_SERVICE_TOKEN');
