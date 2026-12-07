import type { TApiPaginatedResponse, TApiResponse } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { fetchOrNetworkError } from '@/lib/network-error';
import { organizationHeaders } from './organization-store';

/**
 * API client for the keys table (`/integrations/api-keys`, ADR-0034, WA-4-1):
 * personal keys for every staff member, and the company's website and licence
 * machine keys for holders of `integration:manage`.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const API_KEY_TYPES = ['personal', 'website', 'licensing'] as const;
export type TApiKeyType = (typeof API_KEY_TYPES)[number];
export const API_KEY_CONTEXTS = ['project', 'integration', 'mcp', 'other'] as const;
export type TApiKeyContext = (typeof API_KEY_CONTEXTS)[number];
export type TApiKeyScope = Record<string, string[]>;

export type TApiKey = {
	id: string;
	type: TApiKeyType;
	name: string | null;
	start: string | null;
	ownerUserId: string | null;
	ownerName: string | null;
	applicationId: string | null;
	context: TApiKeyContext | null;
	contextLabel: string | null;
	scope: TApiKeyScope | null;
	expiresAt: string | null;
	lastUsedAt: string | null;
	enabled: boolean;
	createdAt: string;
};

export type TCreatePersonalKeyInput = {
	name: string;
	context: TApiKeyContext;
	contextLabel: string | null;
	scope: TApiKeyScope;
	/** Unix milliseconds, or null for "Never". */
	expiresAt: number | null;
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

export function apiKeysQueryOptions(params: { page: number; limit: number; type?: TApiKeyType; search?: string }) {
	return queryOptions({
		queryKey: ['integrations', 'api-keys', params] as const,
		queryFn: async () => {
			const search = new URLSearchParams();
			for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key, String(value));
			const envelope = (await request<TApiKey[]>(`/integrations/api-keys?${search}`)) as TApiPaginatedResponse<TApiKey>;
			return { meta: envelope.pagination, data: envelope.data };
		},
	});
}

export const apiKeyScopeOptionsQueryOptions = () =>
	queryOptions({
		queryKey: ['integrations', 'api-keys', 'scope-options'] as const,
		queryFn: async () => (await request<{ granted: TApiKeyScope; defaultScope: TApiKeyScope }>('/integrations/api-keys/scope-options')).data!,
	});

export const createPersonalKey = (input: TCreatePersonalKeyInput) =>
	send<{ apiKey: TApiKey; secret: string }>('/integrations/api-keys', 'POST', input);
export const revokeApiKey = (id: string) => send<TApiKey>(`/integrations/api-keys/${id}/revoke`, 'POST');
/** Licence machine keys keep a licensing row, so they have their own routes. */
export const issueLicensingKey = (applicationId: string, name: string) =>
	send<{ secret: string }>('/integrations/api-keys/licensing', 'POST', { applicationId, name });
export const revokeLicensingKey = (id: string) => send<unknown>(`/integrations/api-keys/licensing/${id}/revoke`, 'POST');

/** Last millisecond of a `YYYY-MM-DD` business day in Asia/Jakarta (UTC+7, no DST). */
export function endOfJakartaDay(date: string): number {
	const [year, month, day] = date.split('-').map(Number);
	return Date.UTC(year!, month! - 1, day!, 23, 59, 59, 999) - 7 * 60 * 60 * 1000;
}

/** Today in Asia/Jakarta as `YYYY-MM-DD`. */
export function jakartaToday(now = new Date()): string {
	return new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
