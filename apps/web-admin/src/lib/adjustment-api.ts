import type {
	TApiPaginatedResponse,
	TApiResponse,
} from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { fetchOrNetworkError } from '@/lib/network-error';

/**
 * API client for the stock adjustment document workflow
 * (`/stock/adjustments`).
 *
 * @remarks
 * An adjustment is a **document with an approval chain**, not a bare movement:
 * `draft → submitted → approved|rejected → posted|cancelled`. Only `posted`
 * writes ledger rows, and it writes them once.
 *
 * **The client never sends a status, an approver, or an organization.** All
 * four are decided by the backend from the session, because a client that could
 * set them could approve its own adjustment and defeat the workflow. Each
 * transition is its own endpoint for exactly that reason.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Document status. `posted` is final; the movements it wrote are immutable. */
export type TAdjustmentStatus =
	| 'draft'
	| 'submitted'
	| 'approved'
	| 'rejected'
	| 'posted'
	| 'cancelled';

/**
 * Why the count was taken.
 *
 * @remarks
 * `increase`/`decrease` record a known direction; `recount` records the counted
 * total. In every case a line stores counted totals and the backend derives the
 * direction from the difference — so this field is the *reason*, not the
 * mechanism, and a `recount` may legitimately move stock either way.
 */
export type TAdjustmentType = 'increase' | 'decrease' | 'recount';

/** One adjustment document (header). */
export type TStockAdjustment = {
	id: string;
	/** Always a tenant — an adjustment is always raised by an organization. */
	organizationId: string | null;
	code: string;
	warehouseId: string;
	adjustmentType: TAdjustmentType;
	status: TAdjustmentStatus;
	reasonCode: string | null;
	notes: string | null;
	requestedBy: string | null;
	/** Requester display name; only on list rows (U-3), null when the user is gone. */
	requestedByName?: string | null;
	requestedAt: string;
	approvedBy: string | null;
	approvedAt: string | null;
	postedAt: string | null;
	/** Why it was rejected (required on reject, PH-ADJ). */
	rejectionReason: string | null;
	createdAt: string;
	updatedAt: string | null;
	deletedAt: string | null;
};

/**
 * One adjustment line.
 *
 * @remarks
 * `quantityBefore`/`quantityAfter` are counted **totals**, not deltas: the
 * system's belief and the counter's count, so the document is auditable.
 */
export type TStockAdjustmentItem = {
	id: string;
	organizationId: string | null;
	stockAdjustmentId: string;
	/** ADR-0036: the catalog of `itemId` (product, component, material). */
	itemType: TAdjustmentItemType | null;
	itemId: string | null;
	binId: string | null;
	quantityBefore: string;
	quantityAfter: string;
	/** Cost of an increase (IDR minor units); null = moving average or hidden. */
	unitCost: number | null;
	note: string | null;
	createdAt: string;
	updatedAt: string | null;
	deletedAt: string | null;
};

/** A document plus its lines. */
export type TStockAdjustmentDetail = {
	adjustment: TStockAdjustment;
	lines: TStockAdjustmentItem[];
	/** Display names for the ids above (product name + SKU, person name). */
	names?: {
		products: Record<string, { name: string; sku: string }>;
		people: Record<string, string>;
	};
	/**
	 * Average cost (IDR minor units) of each line's balance by line id; `null` =
	 * none yet. Only for `product:read_cost` holders (PH-ADJ).
	 */
	averageCosts?: Record<string, number | null>;
	/** ERP-0320: units of each product or component line, by line id. */
	units?: Record<string, TAdjustmentLineUnit[]>;
};

/** The catalog of an adjusted item. */
export type TAdjustmentItemType = 'product' | 'component' | 'material';

/** What a removed unit becomes when the adjustment posts (owner decision 2026-12-07). */
export type TAdjustmentUnitOutcome = 'lost' | 'damaged';

/** A unit a line removes (`outcome` set) or adds (`outcome` null). */
export type TAdjustmentLineUnit = {
	serialNumber: string;
	outcome: TAdjustmentUnitOutcome | null;
	productUnitId: string | null;
	componentUnitId: string | null;
};

/**
 * One line as the form submits it.
 *
 * @remarks
 * A material sends `quantityAfter`; a product or component names units
 * instead (`removedUnits`, `addedSerialNumbers` at `unitCost`).
 */
export type TAdjustmentLineInput = {
	itemType: TAdjustmentItemType;
	itemId: string;
	binId?: string | null;
	/** The counted total (material only). */
	quantityAfter?: number;
	removedUnits?: { serialNumber: string; outcome: TAdjustmentUnitOutcome }[];
	addedSerialNumbers?: string[];
	/**
	 * Cost of an increase, IDR minor units (opening stock, ADR-0011 §6);
	 * null = the moving average. Only `product:read_cost` holders send it.
	 */
	unitCost?: number | null;
	note?: string | null;
};

/** Fields the create form submits. */
export type TAdjustmentCreateInput = {
	warehouseId: string;
	adjustmentType: TAdjustmentType;
	reasonCode?: string | null;
	notes?: string | null;
	lines: TAdjustmentLineInput[];
};

/** Filter for the adjustment list. */
export type TAdjustmentListParams = {
	page?: number;
	limit?: number;
	warehouseId?: string;
	status?: TAdjustmentStatus;
	adjustmentType?: TAdjustmentType;
	search?: string;
};

async function request<T>(
	path: string,
	init?: RequestInit,
): Promise<TApiResponse<T>> {
	const response = await fetchOrNetworkError(`${API_URL}${path}`, {
		credentials: 'include',
		headers:
			init?.body != null ? { 'Content-Type': 'application/json' } : undefined,
		...init,
	});
	const envelope = (await response.json()) as TApiResponse<T>;
	if (!response.ok) {
		throw new Error(
			envelope.errors?.[0]?.message ?? envelope.message ?? 'Request failed',
		);
	}
	return envelope;
}

/** Builds a query string, skipping absent and empty values. */
function toQuery(params: Record<string, unknown>): string {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value === undefined || value === null || value === '') continue;
		search.set(key, String(value));
	}
	const query = search.toString();
	return query ? `?${query}` : '';
}

/** Fetches one page of adjustment documents. */
export async function listAdjustments(params: TAdjustmentListParams = {}) {
	const envelope = (await request<TStockAdjustment[]>(
		`/stock/adjustments${toQuery(params)}`,
	)) as TApiPaginatedResponse<TStockAdjustment>;
	return { meta: envelope.pagination, data: envelope.data };
}

/** Fetches one document with its lines. */
export async function getAdjustment(adjustmentId: string) {
	const envelope = await request<TStockAdjustmentDetail>(
		`/stock/adjustments/${adjustmentId}`,
	);
	return envelope.data;
}

/** Raises a new adjustment in `draft`. */
export async function createAdjustment(input: TAdjustmentCreateInput) {
	const envelope = await request<TStockAdjustmentDetail>('/stock/adjustments', {
		method: 'POST',
		body: JSON.stringify(input),
	});
	return envelope.data;
}

/** Replaces the lines of a `draft` adjustment. */
export async function setAdjustmentLines(
	adjustmentId: string,
	lines: TAdjustmentLineInput[],
) {
	const envelope = await request<TStockAdjustmentDetail>(
		`/stock/adjustments/${adjustmentId}/lines`,
		{ method: 'PUT', body: JSON.stringify({ lines }) },
	);
	return envelope.data;
}

/**
 * Moves a document along its approval chain.
 *
 * @param adjustmentId - The document
 * @param action - The transition to perform
 * @throws When the edge is illegal for the current status (a 422), or when
 *   approving your own document without `stock_adjustment:approve`
 * @remarks
 * One endpoint per transition rather than a generic `PATCH { status }`: the
 * legal edges live in the backend's state machine, not in whatever the client
 * happens to send.
 */
export async function transitionAdjustment(
	adjustmentId: string,
	action: 'submit' | 'approve' | 'reject' | 'cancel' | 'post',
	/**
	 * `approve`: `{ costs }` unit costs (IDR minor units) by line id;
	 * `reject`: `{ reason }` (required).
	 */
	body?: { costs?: Record<string, number> } | { reason: string },
) {
	const envelope = await request<TStockAdjustment | TStockAdjustmentDetail>(
		`/stock/adjustments/${adjustmentId}/${action}`,
		{ method: 'POST', ...(body ? { body: JSON.stringify(body) } : {}) },
	);
	const data = envelope.data as TStockAdjustmentDetail | TStockAdjustment;
	return 'adjustment' in data ? data.adjustment : data;
}

/** Query options for the adjustment list. */
export const adjustmentsQueryOptions = (params: TAdjustmentListParams = {}) =>
	queryOptions({
		queryKey: ['stock', 'adjustments', params],
		queryFn: () => listAdjustments(params),
	});

/** Query options for one adjustment document. */
export const adjustmentQueryOptions = (adjustmentId: string) =>
	queryOptions({
		queryKey: ['stock', 'adjustments', adjustmentId],
		queryFn: () => getAdjustment(adjustmentId),
	});
