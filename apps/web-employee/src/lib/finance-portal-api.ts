import type { TApiPaginatedResponse, TApiResponse } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { organizationHeaders } from '@/lib/organization-store';
import type { TTravelCategory, TTravelLimitRule, TTravelTransportKind } from '@/lib/travel-limits';

/**
 * API client for the portal's travel costs (`/finance/me/*`, M09-19).
 *
 * @remarks
 * Every route is scoped to the caller by the employee-portal guard, so no
 * call sends an `employeeId`. A settlement or a claim is sent as multipart:
 * the fields as JSON in `payload`, the receipt of line `n` (0-based) as
 * `receipt_<n>`. A multipart body must not set `Content-Type`; the browser
 * adds the boundary. Amounts are integer sen.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const SETTLEMENT_STATUSES = ['draft', 'submitted', 'verified', 'approved', 'rejected', 'paid', 'cancelled'] as const;
export type TSettlementStatus = (typeof SETTLEMENT_STATUSES)[number];
export const CLAIM_STATUSES = ['draft', 'submitted', 'approved', 'rejected', 'paid', 'cancelled'] as const;
export type TClaimStatus = (typeof CLAIM_STATUSES)[number];

/** Statuses the employee may still withdraw (the owner has not decided). */
export const WITHDRAWABLE = ['draft', 'submitted'] as const;
export const isWithdrawable = (status: string) => (WITHDRAWABLE as readonly string[]).includes(status);

/** Settings → Travel as the portal reads it. */
export type TTravelLimits = {
	mealAllowanceInTown: number | null;
	mealAllowanceOutOfTown: number | null;
	limits: TTravelLimitRule[];
	updatedAt: string | null;
};

/** One line the employee sends (receipt goes as a separate file). */
export type TTravelLineInput = {
	expenseDate: string;
	travelCategory: TTravelCategory;
	transportKind: TTravelTransportKind | null;
	nights: number | null;
	description: string;
	amount: number;
	overLimitReason: string | null;
};

/** A stored line; lines finance enters in the ERP carry no travel fields. */
export type TTravelItem = {
	id: string;
	expenseDate: string | null;
	description: string | null;
	amount: number;
	taxAmount: number;
	travelCategory: TTravelCategory | null;
	transportKind: TTravelTransportKind | null;
	nights: number | null;
	isOverLimit: boolean;
	limitAmount: number | null;
	overLimitReason: string | null;
	receiptFileName: string | null;
	receiptUrl: string | null;
};

export type TMySettlement = {
	id: string;
	code: string;
	employeeAdvanceId: string | null;
	projectId: string | null;
	totalAmount: number;
	advanceOffsetAmount: number;
	payableAmount: number;
	paidAmount: number;
	status: TSettlementStatus;
	settlementDate: string | null;
	notes: string | null;
};
export type TMySettlementDetail = TMySettlement & { items: TTravelItem[] };

export type TMyClaim = {
	id: string;
	code: string;
	projectId: string | null;
	claimDate: string | null;
	totalAmount: number;
	status: TClaimStatus;
	notes: string | null;
};
export type TMyClaimDetail = TMyClaim & { items: TTravelItem[] };

/** The form as the pages hand it over: lines with their receipt files. */
export type TTravelSubmission = {
	projectId: string | null;
	notes: string | null;
	items: TTravelLineInput[];
	/** Receipt of each line, by index; `null` for a line without one. */
	receipts: (File | null)[];
};

async function parse<T>(response: Response): Promise<TApiResponse<T>> {
	const text = await response.text();
	const envelope = (text ? JSON.parse(text) : {}) as TApiResponse<T>;
	if (!response.ok) {
		throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? `Request failed (${response.status})`);
	}
	return envelope;
}

const headers = (json: boolean) => ({
	...(json ? { 'Content-Type': 'application/json' } : {}),
	'Accept-Language': currentLanguage(),
	...organizationHeaders(),
});

async function getData<T>(path: string): Promise<T> {
	const envelope = await parse<T>(await fetch(`${API_URL}${path}`, { credentials: 'include', headers: headers(false) }));
	if (envelope.data === null) throw new Error(envelope.message ?? 'No data');
	return envelope.data;
}

async function getPaginated<T>(path: string): Promise<TApiPaginatedResponse<T>> {
	const response = await fetch(`${API_URL}${path}`, { credentials: 'include', headers: headers(false) });
	return (await parse<T>(response)) as unknown as TApiPaginatedResponse<T>;
}

async function post<T>(path: string, body?: FormData): Promise<T> {
	const envelope = await parse<T>(
		await fetch(`${API_URL}${path}`, { method: 'POST', credentials: 'include', headers: headers(false), body }),
	);
	if (envelope.data === null) throw new Error(envelope.message ?? 'No data');
	return envelope.data;
}

/** `payload` JSON plus `receipt_<n>` files (the backend's `parseTravelForm`). */
export function travelFormData(submission: TTravelSubmission): FormData {
	const form = new FormData();
	form.append(
		'payload',
		JSON.stringify({ projectId: submission.projectId, notes: submission.notes, items: submission.items }),
	);
	submission.receipts.forEach((file, index) => {
		if (file) form.append(`receipt_${index}`, file, file.name || `nota-${index + 1}.jpg`);
	});
	return form;
}

const page = (value: number, limit = 20) => `?page=${value}&limit=${limit}`;

export const myTravelLimitsQueryOptions = queryOptions({
	queryKey: ['employee-portal', 'travel-limits'] as const,
	queryFn: () => getData<TTravelLimits>('/finance/me/travel-limits'),
	staleTime: 300_000,
});

/* ------------------------------ settlements ------------------------------ */

export const mySettlementsQueryOptions = (pageNumber = 1, limit = 20) =>
	queryOptions({
		queryKey: ['employee-portal', 'settlements', pageNumber, limit] as const,
		queryFn: () => getPaginated<TMySettlement>(`/finance/me/settlements${page(pageNumber, limit)}`),
	});

export const mySettlementQueryOptions = (id: string) =>
	queryOptions({
		queryKey: ['employee-portal', 'settlements', 'detail', id] as const,
		queryFn: () => getData<TMySettlementDetail>(`/finance/me/settlements/${id}`),
	});

/** Settles a disbursed advance; created already submitted to the owner. */
export const settleAdvance = (advanceId: string, submission: TTravelSubmission) =>
	post<TMySettlementDetail>(`/finance/me/advances/${advanceId}/settlement`, travelFormData(submission));

/** Allowed while the owner has not decided it. */
export const cancelSettlement = (id: string) => post<TMySettlement>(`/finance/me/settlements/${id}/cancel`);

/* --------------------------------- claims -------------------------------- */

export const myClaimsQueryOptions = (pageNumber = 1) =>
	queryOptions({
		queryKey: ['employee-portal', 'claims', pageNumber] as const,
		queryFn: () => getPaginated<TMyClaim>(`/finance/me/claims${page(pageNumber)}`),
	});

export const myClaimQueryOptions = (id: string) =>
	queryOptions({
		queryKey: ['employee-portal', 'claims', 'detail', id] as const,
		queryFn: () => getData<TMyClaimDetail>(`/finance/me/claims/${id}`),
	});

/** Files a travel reimbursement; the project is required. Submitted in one step. */
export const requestClaim = (submission: TTravelSubmission & { projectId: string }) =>
	post<TMyClaimDetail>('/finance/me/claims', travelFormData(submission));

/** Allowed while the owner has not decided it. */
export const cancelClaim = (id: string) => post<TMyClaim>(`/finance/me/claims/${id}/cancel`);
