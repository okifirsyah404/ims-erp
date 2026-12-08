import type { TApiPaginatedResponse, TApiResponse } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { organizationHeaders } from './organization-store';
import { fetchOrNetworkError } from '@/lib/network-error';
import type { TTask } from './task-api';

/**
 * API client for projects (`/projects`, M07, ADR-0011 step 6a). Costs come
 * back as `null` for callers without `project:read_cost`; evidence and
 * receipt URLs are short-lived (10 minutes).
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const PROJECT_STAGES = ['preparation', 'delivery', 'installation', 'testing', 'training', 'handover', 'warranty'] as const;
export type TProjectStage = (typeof PROJECT_STAGES)[number];
/**
 * BE-3-6: the project kind (owner decision 2026-12-07). Both kinds carry
 * goods and service lines; `without_installation` skips the installation,
 * function-test and training stages.
 */
export const PROJECT_KINDS = ['with_installation', 'without_installation'] as const;
export type TProjectKind = (typeof PROJECT_KINDS)[number];
/** Stages a project can no longer be at when it goes back to `without_installation`. */
export const INSTALLATION_STAGES: readonly TProjectStage[] = ['installation', 'testing', 'training'];
/** BE-3-6: the project of a sales document (badge on its header). */
export type TProjectBadge = { id: string; code: string; stage: TProjectStage; kind: TProjectKind };
export const PROJECT_STATUSES = ['active', 'closed', 'cancelled'] as const;
export type TProjectStatus = (typeof PROJECT_STATUSES)[number];
export const EVIDENCE_KINDS = ['testing', 'training', 'bast', 'photo', 'other'] as const;
export type TEvidenceKind = (typeof EVIDENCE_KINDS)[number];
/** Categories the cost form offers; `labor` (M09-18) comes only from a freelance wage. */
export const COST_CATEGORIES = ['material', 'transport', 'accommodation', 'subcontract', 'meal', 'travel_ticket', 'other'] as const;
/** B-48 (BP-5): what a transport cost was for. */
export const TRANSPORT_KINDS = ['fuel', 'toll', 'parking', 'other'] as const;
export type TTransportKind = (typeof TRANSPORT_KINDS)[number];
/** B-48: the person of a cost (`null` = project-wide). */
export type TCostPerson = { id: string; code: string; name: string };
export type TCostCategory = (typeof COST_CATEGORIES)[number] | 'labor';

export const PROJECT_STATUS_VARIANT: Record<TProjectStatus, 'default' | 'secondary' | 'outline'> = {
	active: 'default',
	closed: 'secondary',
	cancelled: 'outline',
};

export type TPerson = { userId: string; name: string };

export type TProject = {
	id: string;
	code: string;
	orderId: string | null;
	orderCode: string;
	quotationCode: string | null;
	customerId: string | null;
	companyId: string | null;
	leadId: string | null;
	customerName: string;
	title: string;
	/** DB-3-3: site check-in radius in metres (default 50) for every site without its own radius. */
	attendanceRadiusMeters: number;
	/** DB-3-5: ISO timestamp; set when the project enters `installation`, editable. */
	installationStartedAt: string | null;
	/** DB-3-5: ISO timestamp; set when the project leaves `installation`, editable. */
	installationFinishedAt: string | null;
	contractValue: number;
	kind: TProjectKind;
	/** Null until assigned (BE-3-6); required before closing. */
	picUserId: string | null;
	pic: TPerson | null;
	targetStartDate: string | null;
	targetEndDate: string | null;
	stage: TProjectStage;
	status: TProjectStatus;
	notes: string | null;
	closedAt: string | null;
	cancelledAt: string | null;
	cancelReason: string | null;
	createdAt: string;
};

/** A checklist task of the project detail (a `/tasks` row, ADR-0035) with its assignee employee. */
export type TProjectTask = Omit<TTask, 'project' | 'stage'> & { stage: TProjectStage | null };

export type TProjectEvidence = {
	id: string;
	taskId: string | null;
	kind: TEvidenceKind;
	fileName: string;
	contentType: string;
	sizeBytes: number;
	note: string | null;
	uploadedBy: string | null;
	uploader: TPerson | null;
	url: string;
	createdAt: string;
};

export type TProjectCost = {
	id: string;
	category: TCostCategory;
	transportKind: TTransportKind | null;
	employee: TCostPerson | null;
	costDate: string;
	amount: number;
	description: string;
	receiptUrl: string | null;
	voidedAt: string | null;
	voidReason: string | null;
	/** M09-19: `employee_advance` only on rows written by an approved advance settlement. */
	paymentSource: TCostRowPaymentSource;
	reference: string | null;
	journalEntryId: string | null;
	/**
	 * M09-19: set when the row was written by an approved travel settlement or
	 * claim (`reference` is that document's code); the server refuses to void it.
	 */
	sourceType: TCostSourceType | null;
};

export type TCostSourceType = 'expense_settlement' | 'expense_claim';

/** B-48 (BP-2): picked by the employee at check-in; `null` = not marked. */
export const MEAL_ZONES = ['in_town', 'out_of_town'] as const;
export type TMealZone = (typeof MEAL_ZONES)[number];

/** B-48 (BP-2): daily meal allowance from verified site visits (display only, not in `total`). */
export type TMealAllowance = {
	rates: { inTown: number | null; outOfTown: number | null };
	total: number;
	byPerson: { employee: TCostPerson; inTownDays: number; outOfTownDays: number; unmarkedDays: number; amount: number }[];
	days: { attendanceId: string; employee: TCostPerson; businessDate: string; mealZone: TMealZone | null }[];
};

export type TProjectCosts = {
	entries: TProjectCost[];
	directTotal: number;
	materials: { id: string; code: string; shippedAt: string | null; value: number }[];
	materialTotal: number;
	total: number;
	contractValue: number;
	/** B-48: valid entries per category and per person, largest first. */
	byCategory: { category: TCostCategory; total: number }[];
	byPerson: { employee: TCostPerson | null; total: number }[];
	mealAllowance: TMealAllowance;
};

export type TProjectDetail = TProject & {
	tasks: TProjectTask[];
	evidence: TProjectEvidence[];
	evidenceComplete: Record<'testing' | 'training' | 'bast', boolean>;
	/** BE-3-6: the stages of the project kind, in order (warranty last). */
	stages: TProjectStage[];
	/** BE-3-6: the evidence kinds closing needs for the project kind. */
	requiredEvidence: TEvidenceKind[];
	/** Active, has a PIC and the closing evidence of its kind is complete. */
	canClose: boolean;
	costs: TProjectCosts | null;
};

/** `PUT /projects/:id` body; `kind` omitted = unchanged (BE-3-6). */
export type TProjectInput = {
	picUserId: string | null;
	targetStartDate: string | null;
	targetEndDate: string | null;
	notes: string | null;
	stage: TProjectStage;
	kind?: TProjectKind;
	/** DB-3-3: integer metres, 1 to 10000; omitted = unchanged. */
	attendanceRadiusMeters?: number;
	/** DB-3-5: ISO 8601; omitted = unchanged, null clears. */
	installationStartedAt?: string | null;
	installationFinishedAt?: string | null;
};

/**
 * `GET /projects/:id/sales-summary` (BE-3-6). Every money field is `null`
 * for a caller without `invoice:read`: hide it, never show 0.
 */
export type TProjectSalesSummary = {
	lead: { id: string; reference: string | null; status: string } | null;
	orders: {
		isCreatingOrder: boolean;
		quotation: { id: string; code: string; revision: number; status: string } | null;
		order: { id: string; code: string; status: string; orderDate: string; total: number | null };
	}[];
	invoices: {
		id: string;
		orderId: string | null;
		number: string | null;
		termKind: string | null;
		date: string | null;
		dueDate: string | null;
		total: number | null;
		paid: number | null;
		outstanding: number | null;
		status: string;
	}[];
	downPayments: { id: string; number: string | null; date: string | null; amount: number | null }[];
	receipts: { id: string; invoiceId: string; number: string; date: string | null; amount: number | null }[];
	deliveryNotes: { id: string; orderId: string; number: string; date: string; warehouseName: string | null; status: string }[];
	returns: { id: string; orderId: string; number: string | null; date: string; status: string }[];
	totals: { contractValue: number; invoiced: number; paid: number; outstanding: number } | null;
};

/** B-45 (KL-9): a task assignee choice, labelled with placement and employment type (null when not an employee). */
export type TWorker = TPerson & { placement: 'office' | 'field' | null; employmentType: string | null; employeeId: string | null };

async function request<T>(path: string, init?: RequestInit): Promise<TApiResponse<T>> {
	const json = init?.body != null && !(init.body instanceof FormData);
	const response = await fetchOrNetworkError(`${API_URL}${path}`, {
		credentials: 'include',
		headers: {
			...organizationHeaders(),
			// Server error messages come back in the UI language.
			'Accept-Language': currentLanguage(),
			...(json ? { 'Content-Type': 'application/json' } : {}),
		},
		...init,
	});
	const envelope = (await response.json()) as TApiResponse<T>;
	if (!response.ok) {
		throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? 'Request failed');
	}
	return envelope;
}

const send = async <T>(path: string, method: string, body?: unknown): Promise<T> =>
	(await request<T>(path, { method, body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body) })).data as T;

/** PK-9 (KL 6.4): one site visit as the owner/HR list shows it. */
export type TSiteVisit = {
	id: string;
	projectId: string;
	employeeId: string;
	businessDate: string;
	checkInAt: string;
	checkOutAt: string | null;
	latitude: string;
	longitude: string;
	checkOutLatitude: string | null;
	checkOutLongitude: string | null;
	distance: number;
	radius: number;
	status: 'verified' | 'out_of_range';
	selfieUrl: string;
	note: string | null;
	mealZone: TMealZone | null;
	employeeName: string | null;
	employeeCode: string | null;
	projectCode: string | null;
	projectTitle: string | null;
};

export type TSiteVisitListParams = {
	page: number;
	limit: number;
	from?: string;
	to?: string;
	projectId?: string;
	employeeId?: string;
	/** U-19: only visits inside or outside the radius. */
	status?: 'verified' | 'out_of_range';
};

/** U-19: the projects that have site visits, for the site-visit filter (`attendance:read`, no `project:read` needed). */
export const siteVisitProjectsQueryOptions = () =>
	queryOptions({
		queryKey: ['projects', 'site-visits', 'projects'] as const,
		queryFn: async () => (await request<{ id: string; code: string; title: string }[]>('/projects/site-attendance/projects')).data ?? [],
	});

/** Every site visit of the organization (`attendance:read`: owner and HR). */
export function siteVisitsQueryOptions(params: TSiteVisitListParams) {
	return queryOptions({
		queryKey: ['projects', 'site-visits', params] as const,
		queryFn: async () => {
			const search = new URLSearchParams();
			for (const [key, value] of Object.entries(params)) {
				if (value !== undefined && value !== '') search.set(key, String(value));
			}
			const envelope = (await request<TSiteVisit[]>(`/projects/site-attendance?${search}`)) as TApiPaginatedResponse<TSiteVisit>;
			return { meta: envelope.pagination, data: envelope.data };
		},
	});
}

/** The check-in point in Google Maps (a Leaflet map on the page is planned later). */
export function googleMapsUrl(latitude: string | number, longitude: string | number): string {
	return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}

export function projectsQueryOptions(params: {
	page?: number;
	limit?: number;
	search?: string;
	status?: TProjectStatus;
	customerId?: string;
	/** BE-3-6: one kind of project. */
	kind?: TProjectKind;
	/** BE-1 server sort (whitelisted by the backend). */
	sort?: 'code' | 'status' | 'title' | 'targetStartDate' | 'targetEndDate' | 'stage' | 'createdAt';
	order?: 'asc' | 'desc';
}) {
	return queryOptions({
		queryKey: ['projects', 'list', params] as const,
		queryFn: async () => {
			const search = new URLSearchParams();
			for (const [key, value] of Object.entries(params)) {
				if (value !== undefined && value !== '') search.set(key, String(value));
			}
			const envelope = (await request<TProject[]>(`/projects${search.size ? `?${search}` : ''}`)) as TApiPaginatedResponse<TProject>;
			return { meta: envelope.pagination, data: envelope.data };
		},
	});
}

export function projectQueryOptions(id: string) {
	return queryOptions({
		queryKey: ['projects', 'detail', id] as const,
		queryFn: async () => (await request<TProjectDetail>(`/projects/${id}`)).data as TProjectDetail,
		retry: false,
	});
}

/** Counts by status/stage plus overdue (`GET /projects/stats`, M01 dashboard). */
export type TProjectStats = {
	active: number;
	closed: number;
	cancelled: number;
	overdue: number;
	byStage: Array<{ stage: TProjectStage; count: number }>;
};

export function projectStatsQueryOptions(organizationId: string | null) {
	return queryOptions({
		queryKey: ['projects', 'stats', organizationId] as const,
		queryFn: async () => (await request<TProjectStats>('/projects/stats')).data as TProjectStats,
		enabled: organizationId !== null,
		staleTime: 60 * 1000,
	});
}

/** BE-3-6: the sales documents of a project (lead, orders with their SPH, invoices, payments, deliveries, returns). */
export function projectSalesSummaryQueryOptions(id: string) {
	return queryOptions({
		queryKey: ['projects', 'detail', id, 'sales-summary'] as const,
		queryFn: async () => (await request<TProjectSalesSummary>(`/projects/${id}/sales-summary`)).data as TProjectSalesSummary,
		retry: false,
	});
}

export function projectStaffQueryOptions() {
	return queryOptions({
		queryKey: ['projects', 'staff'] as const,
		queryFn: async () => (await request<{ pics: TPerson[]; workers: TWorker[] }>('/projects/staff')).data as { pics: TPerson[]; workers: TWorker[] },
	});
}

/** Projects are created only with their sales order (BE-3-6); this edits one. */
export const updateProject = (id: string, input: TProjectInput) => send<TProject>(`/projects/${id}`, 'PUT', input);
export const closeProject = (id: string) => send<TProject>(`/projects/${id}/close`, 'POST');
export const cancelProject = (id: string, reason: string) => send<TProject>(`/projects/${id}/cancel`, 'POST', { reason });
export function uploadEvidence(id: string, input: { file: File; kind: TEvidenceKind; taskId?: string; note?: string }) {
	const body = new FormData();
	body.set('file', input.file);
	body.set('kind', input.kind);
	if (input.taskId) body.set('taskId', input.taskId);
	if (input.note) body.set('note', input.note);
	return send<TProjectEvidence>(`/projects/${id}/evidence`, 'POST', body);
}

export const removeEvidence = (id: string, evidenceId: string) => send<TProjectEvidence>(`/projects/${id}/evidence/${evidenceId}`, 'DELETE');

export const COST_PAYMENT_SOURCES = ['employee_claim', 'petty_cash', 'bank'] as const;
export type TCostPaymentSource = (typeof COST_PAYMENT_SOURCES)[number];
/** Every payment source a cost row can carry; the form offers only {@link COST_PAYMENT_SOURCES}. */
export type TCostRowPaymentSource = TCostPaymentSource | 'employee_advance';

export function addCost(
	id: string,
	input: {
		category: TCostCategory;
		transportKind?: TTransportKind | null;
		employeeId?: string | null;
		costDate: string;
		amount: number;
		description: string;
		receipt?: File | null;
		paymentSource: TCostPaymentSource;
		reference?: string | null;
	},
) {
	const body = new FormData();
	body.set('category', input.category);
	if (input.transportKind && input.category === 'transport') body.set('transportKind', input.transportKind);
	if (input.employeeId) body.set('employeeId', input.employeeId);
	body.set('costDate', input.costDate);
	body.set('amount', String(input.amount));
	body.set('description', input.description);
	body.set('paymentSource', input.paymentSource);
	if (input.reference) body.set('reference', input.reference);
	if (input.receipt) body.set('receipt', input.receipt);
	return send<TProjectCost>(`/projects/${id}/costs`, 'POST', body);
}

/** B-48: the owner / a project manager corrects the meal zone of a check-in day. */
export const setVisitMealZone = (id: string, attendanceId: string, mealZone: TMealZone) =>
	send<unknown>(`/projects/${id}/site-attendance/${attendanceId}/meal-zone`, 'PATCH', { mealZone });
export const voidCost = (id: string, costId: string, reason: string) => send<TProjectCost>(`/projects/${id}/costs/${costId}/void`, 'POST', { reason });

/** DB-3-3: the address of a project site (a shared `location.addresses` row). */
export type TProjectSiteAddress = {
	id: string;
	tags: string[];
	isDefault: boolean;
	addressLine: string;
	villageId: string | null;
	postalCode: string | null;
	rt: string | null;
	rw: string | null;
	contactName: string | null;
	contactPhone: string | null;
	/** Decimal string with seven decimals. */
	latitude: string | null;
	longitude: string | null;
	villagePath: {
		villageId: string;
		villageName: string;
		districtId: string | null;
		districtName: string | null;
		regencyId: string | null;
		regencyName: string | null;
		provinceId: string | null;
		provinceName: string | null;
	} | null;
};

/** One project site (`GET /projects/:id/sites`, BE-3-3). */
export type TProjectSite = {
	id: string;
	projectId: string;
	label: string;
	isActive: boolean;
	/** Own radius in metres; null = follows the project radius. */
	radiusMeters: number | null;
	/** Own radius, else the project radius: the one check-in uses. */
	effectiveRadiusMeters: number;
	isDefault: boolean;
	address: TProjectSiteAddress | null;
};

/** `POST /projects/:id/sites`; the point is required. Radii are whole metres. */
export type TProjectSiteInput = {
	label: string;
	addressLine: string;
	villageId: string | null;
	latitude: number;
	longitude: number;
	/** Null = follow the project radius. */
	radiusMeters: number | null;
};

/** `PATCH /projects/:id/sites/:siteId`: only the fields sent change. */
export type TProjectSitePatch = Partial<TProjectSiteInput> & { isActive?: boolean };

export function projectSitesQueryOptions(projectId: string) {
	return queryOptions({
		// Under the project detail key, so a project save (radius) refreshes the sites.
		queryKey: ['projects', 'detail', projectId, 'sites'] as const,
		queryFn: async () => (await request<TProjectSite[]>(`/projects/${projectId}/sites`)).data ?? [],
	});
}

export const createProjectSite = (projectId: string, input: TProjectSiteInput) => send<TProjectSite>(`/projects/${projectId}/sites`, 'POST', input);
export const updateProjectSite = (projectId: string, siteId: string, patch: TProjectSitePatch) =>
	send<TProjectSite>(`/projects/${projectId}/sites/${siteId}`, 'PATCH', patch);
export const removeProjectSite = (projectId: string, siteId: string) => send<TProjectSite>(`/projects/${projectId}/sites/${siteId}`, 'DELETE');
export const setDefaultProjectSite = (projectId: string, siteId: string) => send<TProjectSite>(`/projects/${projectId}/sites/${siteId}/default`, 'POST');
