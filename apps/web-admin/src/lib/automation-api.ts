import type { TApiPaginatedResponse, TApiResponse } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { fetchOrNetworkError } from '@/lib/network-error';
import { organizationHeaders } from './organization-store';

/**
 * API client for webhooks, their deliveries and the customer email switches
 * (`/automation/webhooks`, `/integrations/notifications`, ADR-0034, WA-4-4).
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Mirrors the backend `EVENT_TOPICS` (automation/contracts/event.contract.ts). */
export const EVENT_TOPICS = [
	'lead.created',
	'lead.follow_up_due',
	'quotation.submitted',
	'quotation.approved',
	'quotation.sent',
	'quotation.won',
	'quotation.lost',
	'quotation.follow_up_due',
	'invoice.issued',
	'receipt.recorded',
	'license.due',
	'service_ticket.updated',
	'supplier_bill.recorded',
	'supplier_bill.due',
	'purchase_return.updated',
	'sales_return.updated',
] as const;
export type TEventTopic = (typeof EVENT_TOPICS)[number];
/** Topics a delivery can carry: the business topics plus the test event. */
export type TDeliveryTopic = TEventTopic | 'webhook.test';

export const DELIVERY_STATUSES = ['pending', 'succeeded', 'failed'] as const;
export type TDeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export const DELIVERY_STATUS_VARIANT: Record<TDeliveryStatus, 'default' | 'secondary' | 'destructive'> = {
	pending: 'secondary',
	succeeded: 'default',
	failed: 'destructive',
};

export const CUSTOMER_EMAIL_TOPICS = ['quotation.sent', 'invoice.issued', 'receipt.recorded'] as const;
export type TCustomerEmailTopic = (typeof CUSTOMER_EMAIL_TOPICS)[number];
export type TCustomerEmailSwitches = Record<TCustomerEmailTopic, boolean>;

export type TWebhook = {
	id: string;
	name: string;
	url: string;
	topics: TEventTopic[];
	isActive: boolean;
	createdBy: string | null;
	createdByName: string | null;
	lastDeliveryAt: string | null;
	createdAt: string;
	updatedAt: string;
};

export type TWebhookInput = { name: string; url: string; topics: TEventTopic[]; isActive: boolean };

export type TDelivery = {
	id: string;
	eventId: string;
	topic: TDeliveryTopic;
	aggregateType: string | null;
	aggregateId: string | null;
	occurredAt: string;
	webhookId: string;
	webhookName: string;
	status: TDeliveryStatus;
	attempts: number;
	nextAttemptAt: string | null;
	lastAttemptAt: string | null;
	responseStatus: number | null;
	errorMessage: string | null;
	payload: Record<string, unknown>;
};

async function request<T>(path: string, init?: RequestInit): Promise<TApiResponse<T>> {
	const response = await fetchOrNetworkError(`${API_URL}${path}`, {
		credentials: 'include',
		headers: {
			...organizationHeaders(),
			'Accept-Language': currentLanguage(),
			...(init?.body != null ? { 'Content-Type': 'application/json' } : {}),
		},
		...init,
	});
	const envelope = (await response.json()) as TApiResponse<T>;
	if (!response.ok) throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? 'Request failed');
	return envelope;
}

const send = async <T>(path: string, method: string, body?: unknown): Promise<T> =>
	(await request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })).data as T;

function search(params: Record<string, unknown>): string {
	const query = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
	return query.size ? `?${query}` : '';
}

export function webhooksQueryOptions(params: { page: number; limit: number }) {
	return queryOptions({
		queryKey: ['automation', 'webhooks', params] as const,
		queryFn: async () => {
			const envelope = (await request<TWebhook[]>(`/automation/webhooks${search(params)}`)) as TApiPaginatedResponse<TWebhook>;
			return { meta: envelope.pagination, data: envelope.data };
		},
	});
}

export const subscribableTopicsQueryOptions = () =>
	queryOptions({
		queryKey: ['automation', 'webhooks', 'topics'] as const,
		queryFn: async () => (await request<{ topic: TEventTopic; permission: string }[]>('/automation/webhooks/topics')).data ?? [],
	});

export function deliveriesQueryOptions(params: { page: number; limit: number; webhookId?: string; topic?: TEventTopic; status?: TDeliveryStatus }) {
	return queryOptions({
		queryKey: ['automation', 'deliveries', params] as const,
		queryFn: async () => {
			const envelope = (await request<TDelivery[]>(`/automation/webhooks/deliveries${search(params)}`)) as TApiPaginatedResponse<TDelivery>;
			return { meta: envelope.pagination, data: envelope.data };
		},
	});
}

export const customerEmailSwitchesQueryOptions = () =>
	queryOptions({
		queryKey: ['automation', 'customer-emails'] as const,
		queryFn: async () => (await request<TCustomerEmailSwitches>('/integrations/notifications')).data!,
	});

export const createWebhook = (input: TWebhookInput) => send<{ webhook: TWebhook; secret: string }>('/automation/webhooks', 'POST', input);
export const updateWebhook = (id: string, input: Partial<TWebhookInput>) => send<TWebhook>(`/automation/webhooks/${id}`, 'PATCH', input);
export const deleteWebhook = (id: string) => send<null>(`/automation/webhooks/${id}`, 'DELETE');
export const rotateWebhookSecret = (id: string) => send<{ webhook: TWebhook; secret: string }>(`/automation/webhooks/${id}/rotate-secret`, 'POST');
export const testWebhook = (id: string) => send<TDelivery>(`/automation/webhooks/${id}/test`, 'POST');
export const resendDelivery = (id: string) => send<TDelivery>(`/automation/webhooks/deliveries/${id}/resend`, 'POST');
export const updateCustomerEmailSwitches = (patch: Partial<TCustomerEmailSwitches>) =>
	send<TCustomerEmailSwitches>('/integrations/notifications', 'PUT', patch);
