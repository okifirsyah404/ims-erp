import type { TApiResponse } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { fetchOrNetworkError } from '@/lib/network-error';
import { organizationHeaders } from './organization-store';

/**
 * API client for the exposed API document and the MCP settings
 * (`/integrations/api-docs/openapi.json`, `/integrations/mcp`, ADR-0034,
 * WA-4-2, WA-4-3).
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export type TOpenApiOperation = {
	operationId?: string;
	summary?: string;
	description?: string;
	tags?: string[];
	'x-permission'?: string[];
	parameters?: { name: string; in: string; required?: boolean; description?: string; schema?: unknown }[];
	requestBody?: { content?: Record<string, { schema?: unknown }> };
	responses?: Record<string, { description?: string; content?: Record<string, { schema?: unknown }> }>;
};
export type TOpenApiDocument = {
	info?: { title?: string; description?: string };
	paths?: Record<string, Record<string, TOpenApiOperation>>;
	components?: { schemas?: Record<string, unknown> };
};

export type TMcpTool = {
	name: string;
	module: string;
	method: string;
	path: string;
	kind: 'read' | 'write';
	permission: string[];
	summary: string;
	enabled: boolean;
};
export type TMcpSettings = { enabled: boolean; url: string; tools: TMcpTool[] };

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

export const exposedApiDocumentQueryOptions = () =>
	queryOptions({
		queryKey: ['integrations', 'api-docs'] as const,
		queryFn: async () => (await request<TOpenApiDocument>('/integrations/api-docs/openapi.json')).data!,
	});

export const mcpSettingsQueryOptions = () =>
	queryOptions({
		queryKey: ['integrations', 'mcp'] as const,
		queryFn: async () => (await request<TMcpSettings>('/integrations/mcp')).data!,
	});

export const setMcpEnabled = async (enabled: boolean) =>
	(await request<TMcpSettings>('/integrations/mcp', { method: 'PUT', body: JSON.stringify({ enabled }) })).data!;
export const setMcpTool = async (name: string, enabled: boolean) =>
	(await request<TMcpTool>(`/integrations/mcp/tools/${encodeURIComponent(name)}`, { method: 'PUT', body: JSON.stringify({ enabled }) })).data!;

/** Inlines `#/components/schemas/X` references for display. */
export function resolveSchema(schema: unknown, components: Record<string, unknown>, depth = 0): unknown {
	if (depth > 6 || schema === null || typeof schema !== 'object') return schema;
	if (Array.isArray(schema)) return schema.map((item) => resolveSchema(item, components, depth + 1));
	const record = schema as Record<string, unknown>;
	if (typeof record.$ref === 'string' && record.$ref.startsWith('#/components/schemas/')) {
		return resolveSchema(components[record.$ref.slice('#/components/schemas/'.length)] ?? {}, components, depth + 1);
	}
	return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, resolveSchema(value, components, depth + 1)]));
}
