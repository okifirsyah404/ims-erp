import type { TApiPaginatedResponse, TApiResponse } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { networkError, readEnvelope } from './api-error';
import { authClient } from './auth-client';
import { erpRoleGrants } from './permissions';
import { fetchOrNetworkError } from '@/lib/network-error';

/**
 * API client for leads (`/projects/leads`, owned by the project module, ADR-0024).
 *
 * @remarks
 * Leads are company-wide and customer-first (DB-4): identity and contact data
 * live on the customer; the lead carries the deal, its needs and item lines.
 * The server decides visibility: `lead:assign` holders see every lead,
 * everyone else only leads assigned to them.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const LEAD_STATUSES = ['new', 'contacted', 'survey', 'quotation', 'won', 'lost'] as const;
export type TLeadStatus = (typeof LEAD_STATUSES)[number];
/** Badge look per status: open stages neutral, won highlighted, lost muted. */
export const LEAD_STATUS_VARIANT: Record<TLeadStatus, 'default' | 'secondary' | 'outline'> = {
	new: 'secondary',
	contacted: 'secondary',
	survey: 'secondary',
	quotation: 'secondary',
	won: 'default',
	lost: 'outline',
};

/** Statuses a person may move an open lead to (won only through conversion). */
export const LEAD_OPEN_STATUSES = ['new', 'contacted', 'survey', 'quotation'] as const;

export const LEAD_SOURCES = ['website', 'whatsapp', 'instagram', 'phone', 'referral', 'walk_in', 'other'] as const;
export type TLeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_ACTIVITY_TYPES = ['call', 'whatsapp', 'email', 'meeting', 'survey', 'note'] as const;
export type TLeadActivityType = (typeof LEAD_ACTIVITY_TYPES)[number];

export const LEAD_ITEM_KINDS = ['product', 'component', 'material'] as const;
export type TLeadItemKind = (typeof LEAD_ITEM_KINDS)[number];

export type TLeadChannel = 'rfq' | 'contact' | 'demo';
export type TPerson = { userId: string; name: string };

/** The customer a lead belongs to (batch-resolved by the backend). */
export type TLeadCustomer = {
	id: string;
	code: string;
	name: string;
	customerType: string;
	companyId: string | null;
	companyName: string | null;
	email: string | null;
	phone: string | null;
};

/** One product, component or material line. */
export type TLeadItem = {
	id: string;
	leadId: string;
	/** ADR-0036: catalog of `itemId` (`product | component | material`). */
	itemType: string | null;
	itemId: string | null;
	productKind: string;
	quantity: string;
	unitPrice: number | null;
	note: string | null;
	sortOrder: number;
	product: {
		id: string;
		code: string;
		sku: string;
		name: string;
		unitLabel: string;
		productKind: string;
	} | null;
};

export type TLead = {
	id: string;
	customerId: string | null;
	customer: TLeadCustomer | null;
	items: TLeadItem[];
	source: TLeadSource;
	status: TLeadStatus;
	needs: string | null;
	estimatedValue: number | null;
	ownerUserId: string | null;
	assignee: TPerson | null;
	nextFollowUpAt: string | null;
	convertedAt: string | null;
	lostReason: string | null;
	channel: TLeadChannel | null;
	reference: string | null;
	createdAt: string;
};

export type TLeadActivity = {
	id: string;
	activityType: TLeadActivityType;
	notes: string;
	occurredAt: string;
	author: TPerson | null;
};

export type TLeadAttachment = { id: string; leadId: string; documentId: string | null };

export type TLeadDetail = TLead & { activities: TLeadActivity[]; attachments: TLeadAttachment[] };

/** The request body of one item line. */
export type TLeadItemInput = {
	productId: string;
	productKind: TLeadItemKind;
	quantity: number;
	unitPrice: number | null;
	note: string | null;
};

export type TLeadInput = {
	customerId: string;
	source: TLeadSource;
	needs: string | null;
	/** Integer IDR minor units. */
	estimatedValue: number | null;
	/** Unix ms. */
	nextFollowUpAt: number | null;
	items: TLeadItemInput[];
};

export type TLeadListParams = {
	page?: number;
	limit?: number;
	search?: string;
	status?: TLeadStatus;
	source?: TLeadSource;
	assigned?: 'me' | 'unassigned';
	followUpDue?: boolean;
	/** BE-1 server sort (whitelisted by the backend). */
	sort?: 'source' | 'estimatedValue' | 'nextFollowUpAt' | 'status' | 'createdAt';
	order?: 'asc' | 'desc';
};

/** Failures throw {@link ApiError} (all field errors, server reference; P7-6). */
async function request<T>(path: string, init?: RequestInit): Promise<TApiResponse<T>> {
	let response: Response;
	try {
		response = await fetch(`${API_URL}${path}`, {
			credentials: 'include',
			headers: {
				// Server error messages come back in the UI language.
				'Accept-Language': currentLanguage(),
				...(init?.body != null && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
			},
			...init,
		});
	} catch (cause) {
		throw networkError(cause);
	}
	return readEnvelope<T>(response);
}

const send = async <T>(path: string, method: string, body?: unknown) =>
	(await request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })).data as T;

export function leadsQueryOptions(params: TLeadListParams) {
	return queryOptions({
		queryKey: ['crm', 'leads', params] as const,
		queryFn: async () => {
			const search = new URLSearchParams();
			for (const [key, value] of Object.entries(params)) {
				if (value !== undefined && value !== '' && value !== false) search.set(key, String(value));
			}
			const envelope = (await request<TLead[]>(`/projects/leads${search.size ? `?${search}` : ''}`)) as TApiPaginatedResponse<TLead>;
			return { meta: envelope.pagination, data: envelope.data };
		},
	});
}

export function leadQueryOptions(id: string) {
	return queryOptions({
		queryKey: ['crm', 'leads', id] as const,
		queryFn: async () => (await request<TLeadDetail>(`/projects/leads/${id}`)).data as TLeadDetail,
		retry: false,
	});
}

export const createLead = (input: TLeadInput & { assignedTo?: string | null }) => send<TLead>('/projects/leads', 'POST', input);
export const updateLead = (id: string, input: Partial<TLeadInput>) => send<TLead>(`/projects/leads/${id}`, 'PATCH', input);
export const setLeadStatus = (id: string, status: TLeadStatus, lostReason?: string) =>
	send<TLead>(`/projects/leads/${id}/status`, 'POST', { status, lostReason });
export const assignLead = (id: string, userId: string | null) => send<TLead>(`/projects/leads/${id}/assign`, 'POST', { userId });
export const addLeadActivity = (
	id: string,
	input: { activityType: TLeadActivityType; notes: string; nextFollowUpAt?: number | null },
) => send<TLeadActivity>(`/projects/leads/${id}/activities`, 'POST', input);
export const convertLead = (id: string) => send<TLead>(`/projects/leads/${id}/convert`, 'POST', {});
export const archiveLead = (id: string) => send<null>(`/projects/leads/${id}`, 'DELETE');
export const leadAttachmentUrl = (leadId: string, attachmentId: string) =>
	send<{ url: string; expiresIn: number }>(`/projects/leads/${leadId}/attachments/${attachmentId}/url`, 'GET');

/** Template download for the lead import. */
export const LEAD_IMPORT_TEMPLATE_URL = `${API_URL}/projects/leads/import/template`;

/** Upload an `.xlsx`/`.csv`; a rejected file throws an {@link ApiError}. */
export async function importLeads(file: File): Promise<{ imported: number; errors: { row: number; code: string; value: string }[] }> {
	const form = new FormData();
	form.set('file', file);
	const response = await fetchOrNetworkError(`${API_URL}/projects/leads/import`, {
		method: 'POST',
		credentials: 'include',
		headers: { 'Accept-Language': currentLanguage() },
		body: form,
	});
	return (await readEnvelope<{ imported: number; errors: { row: number; code: string; value: string }[] }>(response)).data as {
		imported: number;
		errors: { row: number; code: string; value: string }[];
	};
}

/** Roles whose catalog grants include `lead:read` (UX filter only). */
function canReadLeads(role: string): boolean {
	return role
		.split(',')
		.map((name) => name.trim())
		.some((name) => (erpRoleGrants as Record<string, { lead?: readonly string[] }>)[name]?.lead?.includes('read'));
}

/**
 * Assignment candidates: members of the active organization whose role can
 * read leads. UX filter only — the server re-checks every assignment with
 * the organization's (possibly edited) roles.
 */
export function leadAssigneesQueryOptions(enabled: boolean) {
	return queryOptions({
		queryKey: ['crm', 'lead-assignees'] as const,
		enabled,
		staleTime: 60_000,
		queryFn: async (): Promise<TPerson[]> => {
			const { data } = await authClient.organization.listMembers({ query: { limit: 200 } });
			return (data?.members ?? [])
				.filter((member) => canReadLeads(member.role))
				.map((member) => ({ userId: member.userId, name: member.user.name }));
		},
	});
}
