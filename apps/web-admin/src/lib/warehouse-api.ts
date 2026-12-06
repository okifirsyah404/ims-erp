import type {
	TApiPaginatedResponse,
	TApiResponse,
} from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';

/**
 * API client for the warehouse endpoints (`/warehouses`).
 *
 * @remarks
 * The list, create, organization-link and manager-assignment calls are
 * **application-admin-only** (`requireGlobalAdmin`); no organization role holds
 * any `warehouse:*` permission (ADR-0008), and a non-admin gets 403 on reads
 * too, not an empty list. Per-warehouse read/update/archive/storage calls are
 * also open to that warehouse's person in charge (ADR-0017), and
 * `/warehouses/mine` and `/warehouses/linked` are scoped reads.
 *
 * Nothing here sends an organization id on reads; write scope is decided by
 * `organizationId` on the create body, where **omitted means global**.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** One warehouse. `organizationId === null` means global/company-wide. */
export type TWarehouse = {
	id: string;
	organizationId: string | null;
	code: string;
	name: string;
	responsibleEmployeeId: string | null;
	isDefault: boolean;
	isActive: boolean;
	/** Optional display image URL for the warehouse card. */
	imageUrl: string | null;
	createdAt: string;
	updatedAt: string | null;
	deletedAt: string | null;
};

/** The warehouse's shared address row. Only `villageId` links to location data. */
export type TWarehouseAddress = {
	id: string;
	ownerType: string;
	ownerId: string;
	tags: string[];
	isDefault: boolean;
	label: string | null;
	/** Street line (`address_line` column; the key is `addressLine`). */
	addressLine: string;
	rt: string | null;
	rw: string | null;
	postalCode: string | null;
	villageId: string | null;
	latitude: string | null;
	longitude: string | null;
	villagePath?: {
		villageId: string;
		villageName: string;
		districtName: string | null;
		regencyName: string | null;
		provinceName: string | null;
	} | null;
};

/** One storage (bin) inside a warehouse. No zone level. */
export type TWarehouseStorage = {
	id: string;
	warehouseId: string;
	code: string;
	name: string | null;
	binType: string | null;
	capacity: string | null;
	isActive: boolean;
	deletedAt: string | null;
};

/** A list-page warehouse row decorated with backend kind counts. */
export type TWarehouseWithCounts = TWarehouse & {
	productsCount: number;
	componentsCount: number;
	materialsCount: number;
	equipmentsCount: number;
	storagesCount: number;
};

/** A warehouse with its address and bins, as returned by `GET /warehouses/:id`. */
export type TWarehouseDetail = TWarehouse &
	TWarehouseWithCounts & {
		address: TWarehouseAddress | null;
		storages: TWarehouseStorage[];
	};

/** Address fields the form submits. */
export type TWarehouseAddressInput = {
	label?: string | null;
	/** Required by the backend's strict address schema. */
	addressLine: string;
	rt?: string | null;
	rw?: string | null;
	postalCode?: string | null;
	villageId?: string | null;
	latitude?: number | null;
	longitude?: number | null;
};

/** Fields the create form submits. */
export type TWarehouseCreateInput = {
	/** Omit (or `null`) for a global warehouse. */
	organizationId?: string | null;
	/** Omit to let the numbering authority allocate `WH-0001`. */
	code?: string | null;
	name: string;
	responsibleEmployeeId?: string | null;
	isDefault: boolean;
	isActive: boolean;
	address?: TWarehouseAddressInput;
};

/** Fields the edit form submits (BE-8-1: data and address in one `PUT`). */
export type TWarehouseUpdateInput = {
	name: string;
	isDefault: boolean;
	isActive: boolean;
	/** Omitted keeps the current person in charge. */
	responsibleEmployeeId?: string | null;
	/** `null` removes the 1:1 address. */
	address: TWarehouseAddressInput | null;
};

/**
 * One warehouse↔organization link, as returned by the admin endpoints
 * (ERP-0031).
 */
export type TWarehouseOrganizationLink = {
	organizationId: string | null;
	createdAt: string;
};

/**
 * Lists the organizations linked to a warehouse.
 *
 * Application-admin-only (`requireGlobalAdmin`), like every other warehouse
 * write/read in this module.
 */
export async function listWarehouseOrganizations(warehouseId: string) {
	const envelope = await request<TWarehouseOrganizationLink[]>(
		`/warehouses/${warehouseId}/organizations`,
	);
	return envelope.data ?? [];
}

/**
 * Grants an organization access to a warehouse (idempotent).
 *
 * @returns `created: true` when a new link was made, `false` on a retry.
 */
export async function linkWarehouseOrganization(
	warehouseId: string,
	organizationId: string,
) {
	const envelope = await request<{ created: boolean }>(
		`/warehouses/${warehouseId}/organizations`,
		{ method: 'POST', body: JSON.stringify({ organizationId }) },
	);
	if (!envelope.data) throw new Error('Empty response');
	return envelope.data;
}

/**
 * Revokes an organization's access to a warehouse.
 *
 * @throws Error carrying the backend message — a 409 (open borrowings) is
 *   surfaced to the caller so the UI can show the conflict.
 */
export async function unlinkWarehouseOrganization(
	warehouseId: string,
	organizationId: string,
) {
	const envelope = await request<{ removed: boolean }>(
		`/warehouses/${warehouseId}/organizations/${organizationId}`,
		{ method: 'DELETE' },
	);
	if (!envelope.data) throw new Error('Empty response');
	return envelope.data;
}

/** A warehouse linked to the caller's organization, with its bins (ERP-0031). */
export type TWarehouseLinked = TWarehouse & {
	storages: TWarehouseStorage[];
};

/**
 * A warehouse the caller is a person in charge of (ADR-0017).
 *
 * @remarks
 * `GET /warehouses/mine` is session-only: it answers "which warehouses may I
 * manage" for the sidebar and the PIC screens. Application admins get every
 * live warehouse from the same endpoint; a caller with no grant gets an empty
 * array, not a 403.
 */
export type TWarehouseManaged = TWarehouse & {
	storages: TWarehouseStorage[];
};

/** One live person-in-charge grant, as the admin screen shows it. */
export type TWarehouseManager = {
	userId: string;
	/** `null` when the referenced account no longer exists. */
	name: string | null;
	email: string | null;
	assignedBy: string | null;
	assignedAt: string;
};

/** One assignable account for the person-in-charge picker. */
export type TWarehouseManagerCandidate = {
	id: string;
	name: string;
	email: string;
};

/** Lists the warehouses the caller manages (or all, for an app admin). */
export async function listMyWarehouses() {
	const envelope = await request<TWarehouseManaged[]>('/warehouses/mine');
	return envelope.data ?? [];
}

/** Lists the live persons in charge of a warehouse (admin only). */
export async function listWarehouseManagers(warehouseId: string) {
	const envelope = await request<TWarehouseManager[]>(
		`/warehouses/${warehouseId}/managers`,
	);
	return envelope.data ?? [];
}

/** Searches assignable accounts for the person-in-charge picker (admin only). */
export async function searchWarehouseManagerCandidates(search?: string) {
	const query = search ? `?search=${encodeURIComponent(search)}` : '';
	const envelope = await request<TWarehouseManagerCandidate[]>(
		`/warehouses/manager-candidates${query}`,
	);
	return envelope.data ?? [];
}

/** The raw grant row `POST /warehouses/:id/managers` answers with (no name/email). */
export type TWarehouseManagerAssignment = {
	id: string;
	warehouseId: string;
	userId: string | null;
	assignedBy: string | null;
	createdAt: string;
};

/**
 * Grants a user person-in-charge access to a warehouse (admin only).
 *
 * @remarks
 * Answers with the stored grant row; refetch {@link listWarehouseManagers} for
 * the resolved name and email.
 */
export async function assignWarehouseManager(
	warehouseId: string,
	userId: string,
) {
	const envelope = await request<TWarehouseManagerAssignment>(
		`/warehouses/${warehouseId}/managers`,
		{ method: 'POST', body: JSON.stringify({ userId }) },
	);
	if (!envelope.data) throw new Error('Empty response');
	return envelope.data;
}

/**
 * Revokes a person-in-charge grant (admin only, idempotent).
 *
 * @returns `removed: false` when no live grant existed.
 */
export async function unassignWarehouseManager(
	warehouseId: string,
	userId: string,
) {
	const envelope = await request<{ removed: boolean }>(
		`/warehouses/${warehouseId}/managers/${userId}`,
		{ method: 'DELETE' },
	);
	if (!envelope.data) throw new Error('Empty response');
	return envelope.data;
}

/**
 * Lists warehouses linked to the caller's active organization.
 *
 * Organization-scoped (not admin-only): mounted on the `erp` guard and
 * returns only the caller's own links. This is the picker source for
 * member-facing flows (asset place/transfer, stock operations) — the admin
 * warehouse list is not readable by organization roles.
 */
export async function listLinkedWarehouses() {
	const envelope = await request<TWarehouseLinked[]>('/warehouses/linked');
	return envelope.data ?? [];
}

async function request<T>(
	path: string,
	init?: RequestInit,
): Promise<TApiResponse<T>> {
	const response = await fetch(`${API_URL}${path}`, {
		credentials: 'include',
		headers:
			init?.body != null ? { 'Content-Type': 'application/json' } : undefined,
		...init,
	});
	let envelope: TApiResponse<T>;
	try {
		envelope = (await response.json()) as TApiResponse<T>;
	} catch {
		// Empty or non-JSON body (e.g. a bare 404/500 from the server) — surface
		// the status instead of a cryptic JSON.parse error.
		throw new Error(`HTTP ${response.status}`);
	}
	if (!response.ok) {
		throw new Error(
			envelope.errors?.[0]?.message ?? envelope.message ?? 'Request failed',
		);
	}
	return envelope;
}

/** Fetches one page of warehouses. */
export async function listWarehouses(params?: {
	page?: number;
	limit?: number;
	search?: string;
	/** `'global'` selects `organization_id IS NULL`; omit for every scope. */
	scope?: string;
	includeArchived?: boolean;
	isActive?: boolean;
	/** Lifecycle bucket. `archived` selects only soft-deleted rows. */
	status?: 'all' | 'active' | 'inactive' | 'archived';
	sortBy?: 'name' | 'code' | 'status';
	sortDir?: 'asc' | 'desc';
}) {
	const search = new URLSearchParams();
	if (params?.page) search.set('page', String(params.page));
	if (params?.limit) search.set('limit', String(params.limit));
	if (params?.search) search.set('search', params.search);
	if (params?.scope) search.set('scope', params.scope);
	if (params?.includeArchived) search.set('includeArchived', 'true');
	if (params?.isActive !== undefined) {
		search.set('isActive', String(params.isActive));
	}
	if (params?.status) search.set('status', params.status);
	if (params?.sortBy) search.set('sortBy', params.sortBy);
	if (params?.sortDir) search.set('sortDir', params.sortDir);
	const query = search.toString();

	const envelope = (await request<TWarehouseWithCounts[]>(
		`/warehouses${query ? `?${query}` : ''}`,
	)) as TApiPaginatedResponse<TWarehouseWithCounts>;
	return { meta: envelope.pagination, data: envelope.data };
}

/** Fetches one warehouse with its address and storages. */
export async function getWarehouse(warehouseId: string) {
	const envelope = await request<TWarehouseDetail>(`/warehouses/${warehouseId}`);
	return envelope.data;
}

/** Creates a warehouse, optionally with its address in the same transaction. */
export async function createWarehouse(input: TWarehouseCreateInput) {
	const envelope = await request<TWarehouseDetail>('/warehouses', {
		method: 'POST',
		body: JSON.stringify(input),
	});
	return envelope.data;
}

/**
 * Updates a warehouse: its fields and its 1:1 address in one request.
 *
 * @returns The full warehouse detail (same shape as `GET /warehouses/:id`).
 */
export async function updateWarehouse(
	warehouseId: string,
	input: TWarehouseUpdateInput,
) {
	const envelope = await request<TWarehouseDetail>(`/warehouses/${warehouseId}`, {
		method: 'PUT',
		body: JSON.stringify(input),
	});
	return envelope.data;
}

/**
 * Builds a full update body from a loaded detail, so a one-field change
 * (e.g. the list's active toggle) does not drop the address.
 */
export function warehouseUpdateBody(
	detail: TWarehouseDetail,
	overrides: Partial<Omit<TWarehouseUpdateInput, 'address'>> = {},
): TWarehouseUpdateInput {
	const address = detail.address;
	return {
		name: detail.name,
		isDefault: detail.isDefault,
		isActive: detail.isActive,
		responsibleEmployeeId: detail.responsibleEmployeeId,
		address: address
			? {
					label: address.label,
					addressLine: address.addressLine,
					rt: address.rt,
					rw: address.rw,
					postalCode: address.postalCode,
					villageId: address.villageId,
					latitude: address.latitude === null ? null : Number(address.latitude),
					longitude: address.longitude === null ? null : Number(address.longitude),
				}
			: null,
		...overrides,
	};
}

/**
 * Archives a warehouse (soft delete).
 *
 * @returns The archived row.
 */
export async function archiveWarehouse(warehouseId: string) {
	const envelope = await request<TWarehouse>(`/warehouses/${warehouseId}`, {
		method: 'DELETE',
	});
	return envelope.data;
}

/** Adds a storage (bin) to a warehouse. */
export async function createStorage(
	warehouseId: string,
	input: {
		code: string;
		name?: string | null;
		binType?: string | null;
		/** Decimal string, matching the `numeric(18,3)` column. */
		capacity?: string | null;
		isActive?: boolean;
	},
) {
	const envelope = await request<TWarehouseStorage>(
		`/warehouses/${warehouseId}/storages`,
		{ method: 'POST', body: JSON.stringify(input) },
	);
	return envelope.data;
}

/**
 * Archives a storage.
 *
 * @returns The archived row.
 */
export async function archiveStorage(warehouseId: string, storageId: string) {
	const envelope = await request<TWarehouseStorage>(
		`/warehouses/${warehouseId}/storages/${storageId}`,
		{ method: 'DELETE' },
	);
	return envelope.data;
}

/** Fields the storage edit form submits. `code` is immutable. */
export type TWarehouseStorageUpdateInput = {
	name?: string | null;
	binType?: string | null;
	capacity?: string | null;
	isActive?: boolean;
};

/**
 * Updates a storage's mutable fields.
 *
 * @returns The updated row.
 */
export async function updateStorage(
	warehouseId: string,
	storageId: string,
	input: TWarehouseStorageUpdateInput,
) {
	const envelope = await request<TWarehouseStorage>(
		`/warehouses/${warehouseId}/storages/${storageId}`,
		{ method: 'PATCH', body: JSON.stringify(input) },
	);
	return envelope.data;
}

/** Query options for the warehouse list. */
export const warehousesQueryOptions = (
	params: Parameters<typeof listWarehouses>[0] = {},
) =>
	queryOptions({
		queryKey: ['warehouses', params],
		queryFn: () => listWarehouses(params),
	});

/** Query options for one warehouse. */
export const warehouseQueryOptions = (warehouseId: string) =>
	queryOptions({
		queryKey: ['warehouses', warehouseId],
		queryFn: () => getWarehouse(warehouseId),
	});

/** Query options for a warehouse's organization links (admin). */
export const warehouseOrganizationsQueryOptions = (warehouseId: string) =>
	queryOptions({
		queryKey: ['warehouses', warehouseId, 'organizations'],
		queryFn: () => listWarehouseOrganizations(warehouseId),
	});

/** Query options for the caller's linked warehouses (org-scoped). */
export const linkedWarehousesQueryOptions = () =>
	queryOptions({
		queryKey: ['warehouses', 'linked'],
		queryFn: () => listLinkedWarehouses(),
	});

/**
 * Query options for the warehouses the caller manages (ADR-0017).
 *
 * @remarks
 * Session-only on the backend, so it works for a person in charge without an
 * active organization. The sidebar and the route guard read it through
 * `ensureQueryData` on a cache miss, which is why the key is stable and takes
 * no parameters.
 */
export const myWarehousesQueryOptions = () =>
	queryOptions({
		queryKey: ['warehouses', 'mine'],
		queryFn: () => listMyWarehouses(),
	});

/** Query options for a warehouse's live persons in charge (admin only). */
export const warehouseManagersQueryOptions = (warehouseId: string) =>
	queryOptions({
		queryKey: ['warehouses', warehouseId, 'managers'],
		queryFn: () => listWarehouseManagers(warehouseId),
	});

/** Query options for the person-in-charge picker search (admin only). */
export const warehouseManagerCandidatesQueryOptions = (search: string) =>
	queryOptions({
		queryKey: ['warehouses', 'manager-candidates', search],
		queryFn: () => searchWarehouseManagerCandidates(search || undefined),
	});
