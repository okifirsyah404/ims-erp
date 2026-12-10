import type { TApiPaginatedResponse, TApiResponse } from '@ims-erp/common';
import { percentOf } from '@ims-erp/common/money';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import type { TCompanyProfile } from './company-api';
import type { TItemUnitLabel, TProductKind } from './inventory-api';
import type { TPerson } from './lead-api';
import type { TProjectBadge, TProjectKind } from './project-api';
import { fetchOrNetworkError } from '@/lib/network-error';

/**
 * API client for quotations / SPH (`/sales/quotations`, ADR-0011 step 3c).
 *
 * @remarks
 * Quotations are company-wide. The server decides visibility (approvers and
 * auditors see all, billing staff see deals, everyone else their own) and
 * recomputes every total; the previews here are UX only.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const QUOTATION_STATUSES = [
	'draft',
	'submitted',
	'approved',
	'rejected',
	'sent',
	'superseded',
	'won',
	'lost',
] as const;
export type TQuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const QUOTATION_STATUS_VARIANT: Record<TQuotationStatus, 'default' | 'secondary' | 'outline' | 'destructive'> = {
	draft: 'outline',
	submitted: 'secondary',
	approved: 'secondary',
	rejected: 'destructive',
	sent: 'secondary',
	superseded: 'outline',
	won: 'default',
	lost: 'outline',
};

/** Statuses that can still be closed as lost ("Batal"). */
export const QUOTATION_OPEN_STATUSES: readonly TQuotationStatus[] = ['draft', 'submitted', 'approved', 'rejected', 'sent'];

export const QUOTATION_LOST_REASONS = ['price', 'competitor', 'project_cancelled', 'no_response', 'other'] as const;
export type TQuotationLostReason = (typeof QUOTATION_LOST_REASONS)[number];

/** Default VAT (11% effective), owner decision 2026-10-31; the server applies the same. */
export const DEFAULT_VAT_RATE_BPS = 1100;

export type TPaymentScheduleItem = { label: string; percentBps: number };

export type TQuotationCustomerSnapshot = {
	code: string;
	name: string;
	type: string;
	email: string | null;
	phone: string | null;
	whatsapp: string | null;
	taxId: string | null;
	addressLine: string | null;
	postalCode: string | null;
};

export type TQuotation = {
	id: string;
	code: string;
	baseCode: string;
	revision: number;
	title: string;
	/** Coloured-bar title on the print; null prints "QUOTATION". */
	heading: string | null;
	customerId: string | null;
	/** The billed company, when the person acts for one. */
	companyId: string | null;
	customerSnapshot: TQuotationCustomerSnapshot;
	leadId: string | null;
	/** BE-3-6: the kind of the project the order creates or joins. */
	projectKind: TProjectKind;
	/** BE-3-6: existing project a renewal or add-on joins; null = the order creates one. */
	projectId: string | null;
	attention: string | null;
	status: TQuotationStatus;
	/** `YYYY-MM-DD` (Asia/Jakarta). */
	quotationDate: string;
	validUntil: string | null;
	paymentTerms: string | null;
	paymentSchedule: TPaymentScheduleItem[] | null;
	guarantee: string | null;
	vatEnabled: boolean;
	vatRateBps: number;
	/** OC4: why the VAT rate differs from the tax master's; null when it does not. */
	vatRateReason: string | null;
	/** Integer IDR minor units: sum of quantity × unit price before any discount (stored cache). */
	subtotal: number;
	/** BE-12-1: net discount on the sub total in basis points (500 = 5%). */
	netDiscountRateBps: number;
	/** BE-12-1: sub total × rate, half-even to the sen. */
	netDiscountAmount: number;
	/** Line discounts plus the net discount. */
	discountTotal: number;
	/** VAT on the total after discount. */
	taxTotal: number;
	grandTotal: number;
	notes: string | null;
	terms: string | null;
	createdBy: string | null;
	rejectedReason: string | null;
	lostReason: TQuotationLostReason | null;
	lostNote: string | null;
	createdAt: string;
	/** End of the valid-until Jakarta day (unix ms); informational. */
	expiresAt: number | null;
	expired: boolean;
};

export type TQuotationItem = {
	id: string;
	/** BE-12-1: the section the line is grouped in. */
	sectionId: string;
	itemType: TProductKind | null;
	itemId: string | null;
	sku: string | null;
	name: string;
	specification: string | null;
	/** BE-12-1: the DETAIL column of the SPH. */
	note: string | null;
	/** Short-lived URL of the snapshotted item photo. */
	imageUrl: string | null;
	unit: TItemUnitLabel;
	/** Decimal string, up to three decimals. */
	quantity: string;
	unitPrice: number;
	discountAmount: number;
	lineTotal: number;
	sortOrder: number;
};

export type TQuotationHistoryEntry = {
	id: string;
	fromStatus: TQuotationStatus | null;
	toStatus: TQuotationStatus;
	changedAt: string;
	note: string | null;
	by: TPerson | null;
};

/** BE-12-1: a titled group of lines with its computed total. */
export type TQuotationSection = {
	id: string;
	/** Empty for an untitled section. */
	title: string;
	sortOrder: number;
	/** Sum of the line totals of the section (integer IDR minor units). */
	total: number;
	items: TQuotationItem[];
};

export type TQuotationDetail = TQuotation & {
	/** BE-12-1: sections in print order (a quotation without titles has one untitled section). */
	sections: TQuotationSection[];
	/** Sum of the section totals: the printed "Sub total". */
	sectionsSubtotal: number;
	/** sectionsSubtotal − netDiscountAmount: the VAT base. */
	totalAfterDiscount: number;
	revisions: Pick<TQuotation, 'id' | 'code' | 'revision' | 'status' | 'grandTotal' | 'createdAt'>[];
	history: TQuotationHistoryEntry[];
	creator: TPerson | null;
	approver: TPerson | null;
	/** The live sales order of a Deal (`won`) SPH. */
	salesOrder: { id: string; code: string; status: string } | null;
	/** BE-3-6: the project of the Deal order, or the existing project the SPH names. */
	project: TProjectBadge | null;
};

export type TQuotationLineInput = {
	itemType: TProductKind | null;
	itemId: string | null;
	name: string | null;
	specification: string | null;
	unit: TItemUnitLabel | null;
	quantity: string;
	unitPrice: number | null;
	discountAmount: number;
	/** BE-12-1: detail/note (up to 200 characters). */
	note?: string | null;
};

/** BE-12-1: one section of the request; `id` keeps an existing section on update. */
export type TQuotationSectionInput = {
	id?: string | null;
	title: string;
	sortOrder?: number;
	items: TQuotationLineInput[];
};

export type TQuotationInput = {
	customerId: string;
	companyId: string | null;
	leadId?: string | null;
	/** B-31: the paid service ticket this SPH bills (create only). */
	ticketId?: string | null;
	/** BE-3-6: required kind (server default `with_installation`). */
	projectKind: TProjectKind;
	/** BE-3-6: a live project of the same customer the order joins; null = new project. */
	projectId: string | null;
	title: string;
	heading: string | null;
	attention: string | null;
	paymentTerms: string | null;
	paymentSchedule: TPaymentScheduleItem[] | null;
	guarantee: string | null;
	quotationDate: string;
	/** FU3: required. */
	validUntil: string;
	vatEnabled: boolean;
	vatRateBps: number | null;
	/** OC4: required when the rate differs from the tax master's. */
	vatRateReason: string | null;
	notes: string | null;
	terms: string | null;
	/** BE-12-1: net discount on the sub total in basis points (0–10000, default 0). */
	netDiscountRateBps?: number;
	/** BE-12-1: replaces the flat lines. */
	sections: TQuotationSectionInput[];
};

export type TQuotationListParams = {
	page?: number;
	limit?: number;
	search?: string;
	status?: TQuotationStatus;
	customerId?: string;
	/** FU3: open quotations past their valid-until date. */
	expired?: boolean;
	/** BE-1 server sort (whitelisted by the backend). */
	sort?: 'code' | 'status' | 'quotationDate' | 'validUntil' | 'createdAt';
	order?: 'asc' | 'desc';
};

async function request<T>(path: string, init?: RequestInit): Promise<TApiResponse<T>> {
	const response = await fetchOrNetworkError(`${API_URL}${path}`, {
		credentials: 'include',
		headers: {
			// Server error messages come back in the UI language.
			'Accept-Language': currentLanguage(),
			...(init?.body != null ? { 'Content-Type': 'application/json' } : {}),
		},
		...init,
	});
	const envelope = (await response.json()) as TApiResponse<T>;
	if (!response.ok) {
		throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? 'Request failed');
	}
	return envelope;
}

const send = async <T>(path: string, method: string, body?: unknown) =>
	(await request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })).data as T;

/** The tax master's PPN rate on a date (OC4); `fromMaster` false = the standard rate. */
export function vatRateQueryOptions(date: string) {
	return queryOptions({
		queryKey: ['sales', 'quotations', 'vat-rate', date] as const,
		queryFn: async () =>
			(await request<{ rateBps: number; fromMaster: boolean }>(`/sales/quotations/vat-rate?date=${encodeURIComponent(date)}`)).data!,
		staleTime: 5 * 60_000,
	});
}

/** Whole rupiah typed in a percent-discount line → the discount in IDR minor units (half-up). */
export function percentDiscount(grossMinor: number, percent: string): number {
	const value = Number(percent || '0');
	if (!Number.isFinite(value) || value <= 0) return 0;
	return Math.round((grossMinor * Math.min(value, 100)) / 100);
}

export function quotationsQueryOptions(params: TQuotationListParams) {
	return queryOptions({
		queryKey: ['sales', 'quotations', params] as const,
		queryFn: async () => {
			const search = new URLSearchParams();
			for (const [key, value] of Object.entries(params)) {
				if (value !== undefined && value !== '') search.set(key, String(value));
			}
			const envelope = (await request<TQuotation[]>(
				`/sales/quotations${search.size ? `?${search}` : ''}`,
			)) as TApiPaginatedResponse<TQuotation>;
			return { meta: envelope.pagination, data: envelope.data };
		},
	});
}

export function quotationQueryOptions(id: string) {
	return queryOptions({
		queryKey: ['sales', 'quotations', id] as const,
		queryFn: async () => (await request<TQuotationDetail>(`/sales/quotations/${id}`)).data as TQuotationDetail,
		retry: false,
	});
}

/**
 * What the public SPH print view shows (ERP-0067): opened by the backend's
 * headless Chromium with a short-lived render token, no session.
 */
export function quotationRenderQueryOptions(id: string, token: string) {
	return queryOptions({
		queryKey: ['sales', 'quotations', id, 'render'] as const,
		queryFn: async () =>
			(await request<{ quotation: TQuotationDetail; profile: TCompanyProfile | null }>(
				`/sales/public/v1/render/quotations/${id}?token=${encodeURIComponent(token)}`,
			)).data!,
		retry: false,
	});
}

/** B-41: the public link to a document's PDF (made once by the server, then reused). */
export type TPdfLink = { url: string; fileName: string; expiresAt: string | null };

/** B-41: the SPH PDF link of a sent or won quotation. */
export const quotationShareLink = (id: string) => send<TPdfLink>(`/sales/quotations/${id}/share-link`, 'POST');

export const createQuotation = (input: TQuotationInput) => send<TQuotation>('/sales/quotations', 'POST', input);
export const updateQuotation = (id: string, input: TQuotationInput) =>
	send<TQuotation>(`/sales/quotations/${id}`, 'PATCH', input);
export const submitQuotation = (id: string) => send<TQuotation>(`/sales/quotations/${id}/submit`, 'POST');
export const decideQuotation = (id: string, decision: 'approve' | 'reject', reason?: string) =>
	send<TQuotation>(`/sales/quotations/${id}/decision`, 'POST', { decision, reason });
export const reviseQuotation = (id: string) => send<TQuotation>(`/sales/quotations/${id}/revisions`, 'POST');
export const sendQuotation = (id: string) => send<TQuotation>(`/sales/quotations/${id}/send`, 'POST');
export const markQuotationLost = (id: string, reason: TQuotationLostReason, note?: string) =>
	send<TQuotation>(`/sales/quotations/${id}/lost`, 'POST', { reason, note });

/** round(quantity × price) for a decimal quantity with up to three decimals (UX preview). */
export function previewLineTotal(line: Pick<TQuotationLineInput, 'quantity' | 'unitPrice' | 'discountAmount'>): number {
	const quantity = Number(line.quantity);
	if (!Number.isFinite(quantity) || line.unitPrice == null) return 0;
	return Math.round(Math.round(quantity * 1000) * line.unitPrice / 1000) - line.discountAmount;
}

/** The live preview of a quotation's totals (WA-10-2), one entry per section. */
export type TQuotationPreview = {
	/** Sum of the line totals of each section, in section order. */
	sectionTotals: number[];
	/** Sum of quantity × unit price before any discount. */
	subtotal: number;
	/** Sum of the section totals: the printed "Sub total" (SUB JUMLAH). */
	sectionsSubtotal: number;
	/** sectionsSubtotal × net discount rate, half-even to the sen. */
	netDiscountAmount: number;
	/** Line discounts plus the net discount. */
	discountTotal: number;
	/** sectionsSubtotal − netDiscountAmount: the VAT base. */
	totalAfterDiscount: number;
	taxTotal: number;
	grandTotal: number;
};

/**
 * Section totals, sub total, net discount, VAT and grand total as the server
 * computes them (BE-12-1). UX preview only: the backend recomputes and owns
 * the saved totals.
 */
export function previewTotals(
	sections: readonly (readonly Pick<TQuotationLineInput, 'quantity' | 'unitPrice' | 'discountAmount'>[])[],
	vatEnabled: boolean,
	vatRateBps: number,
	netDiscountRateBps = 0,
): TQuotationPreview {
	const sectionTotals = sections.map((lines) => lines.reduce((sum, line) => sum + previewLineTotal(line), 0));
	const lineDiscounts = sections.flat().reduce((sum, line) => sum + line.discountAmount, 0);
	const sectionsSubtotal = sectionTotals.reduce((sum, total) => sum + total, 0);
	const netDiscountAmount = netDiscountRateBps > 0 ? percentOf(sectionsSubtotal, netDiscountRateBps) : 0;
	const totalAfterDiscount = sectionsSubtotal - netDiscountAmount;
	const taxTotal = vatEnabled ? Math.round((totalAfterDiscount * vatRateBps) / 10_000) : 0;
	return {
		sectionTotals,
		subtotal: sectionsSubtotal + lineDiscounts,
		sectionsSubtotal,
		netDiscountAmount,
		discountTotal: lineDiscounts + netDiscountAmount,
		totalAfterDiscount,
		taxTotal,
		grandTotal: totalAfterDiscount + taxTotal,
	};
}

/** Terms typed one per line become list items; a typed "1." or "-" marker is dropped (the SPH print numbers them, WA-10-2). */
export function termLines(terms: string): string[] {
	return terms
		.split(/\r?\n/)
		.map((line) => line.replace(/^\s*(?:\d+[.)]|[-•*])\s*/, '').trim())
		.filter((line) => line !== '');
}
