import type { TApiPaginatedResponse, TApiResponse } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { API_URL } from '@/lib/api-url';

/**
 * Every backend call web-investor makes, with the request and response types
 * it assumes (ERP-0254, spec Part B3).
 *
 * @remarks
 * One file on purpose: the portal API (`/investors/portal/v1`) was written in
 * parallel with this app, so this is the single place to reconcile against the
 * backend contract. Amounts are integer IDR minor units (sen, ADR-0002);
 * business dates are `YYYY-MM-DD` (Asia/Jakarta); timestamps are unix ms (or an
 * ISO string, both accepted by `new Date`).
 *
 * Every portal route is scoped to the caller by the backend `investor-portal`
 * guard: no request carries an investor id.
 */

export const PORTAL_PREFIX = '/investors/portal/v1';

/** Unix ms or an ISO timestamp, as the envelope serialises it. */
export type TTimestamp = number | string;
/** Integer IDR minor units (sen). */
export type TMinor = number;

/* ------------------------------------------------------------------ *
 * Vocabularies (mirror `apps/backend/drizzle/schemas/investor.schema.ts`)
 * ------------------------------------------------------------------ */

export const FUND_DIRECTIONS = ['in', 'out'] as const;
export type TFundDirection = (typeof FUND_DIRECTIONS)[number];
export const FUND_SOURCES = ['initial', 'portal_request', 'owner_entry'] as const;
export type TFundSource = (typeof FUND_SOURCES)[number];
export const FUND_STATUSES = ['submitted', 'approved', 'received', 'paid', 'rejected', 'cancelled'] as const;
export type TFundStatus = (typeof FUND_STATUSES)[number];
export const AGREEMENT_KINDS = ['capital', 'loan', 'project_fund'] as const;
export type TAgreementKind = (typeof AGREEMENT_KINDS)[number];
export const AGREEMENT_STATUSES = ['draft', 'active', 'completed', 'cancelled'] as const;
export type TAgreementStatus = (typeof AGREEMENT_STATUSES)[number];
export type TLoanReturnType = 'percent_per_year' | 'fixed_amount';
export const INSTALLMENT_STATUSES = ['scheduled', 'paid', 'cancelled'] as const;
export type TInstallmentStatus = (typeof INSTALLMENT_STATUSES)[number];
export const PERIOD_STATUSES = ['draft', 'approved', 'paid', 'cancelled'] as const;
export type TPeriodStatus = (typeof PERIOD_STATUSES)[number];
export const LINE_STATUSES = ['pending', 'paid', 'skipped'] as const;
export type TLineStatus = (typeof LINE_STATUSES)[number];
export const SETTLEMENT_STATUSES = ['draft', 'approved', 'paid', 'cancelled'] as const;
export type TSettlementStatus = (typeof SETTLEMENT_STATUSES)[number];

/* ------------------------------------------------------------------ *
 * Response types
 * ------------------------------------------------------------------ */

/** `GET /me/status`: the only portal route answering without a trusted device. */
export type TPortalStatus = {
	investor: { id: string; code: string; name: string };
	deviceVerified: boolean;
};

/** `POST /device/challenge` → when the emailed code stops working. */
export type TDeviceChallenge = { expiresAt: TTimestamp };
/** `POST /device/verify` body. */
export type TDeviceVerifyInput = { code: string; label?: string };

/** Headline figures; `*Pct` are percentages (12.5 = 12.5 %), `null` without a base. */
export type TPortalCards = {
	totalInvested: TMinor;
	capitalBalance: TMinor;
	loanOutstanding: TMinor;
	projectFundActive: TMinor;
	profitShareThisYear: TMinor;
	profitShareTotal: TMinor;
	returnPct: number | null;
	changeVsLastYearPct: number | null;
};

/** `GET /me`: contact data (read only in the portal) plus the cards. */
export type TPortalMe = {
	id: string;
	code: string;
	name: string;
	email: string;
	phone: string | null;
	address: string | null;
	taxId: string | null;
	bankName: string | null;
	bankAccountNumber: string | null;
	bankAccountHolder: string | null;
	cards: TPortalCards;
	/**
	 * Capital balance minus pending (`submitted`/`approved`) withdrawals, never
	 * below zero (decision 3). The backend re-checks it on every request.
	 */
	withdrawable: TMinor;
};

/** One investor fund movement (`investor.fund_transactions`). */
export type TFundTransaction = {
	id: string;
	code: string;
	direction: TFundDirection;
	source: TFundSource;
	agreementKind: TAgreementKind;
	amount: TMinor;
	status: TFundStatus;
	transferDate: string | null;
	effectiveDate: string | null;
	note: string | null;
	rejectionReason: string | null;
	proofDocumentId: string | null;
	createdAt: TTimestamp;
	decidedAt: TTimestamp | null;
	cancelledAt: TTimestamp | null;
};

/** Period columns of `investor.profit_sharing_periods` shown as calculation steps. */
export type TPeriodBreakdown = {
	profitBeforeTax: TMinor;
	incomeTax: TMinor;
	profitAfterTax: TMinor;
	lossCarriedIn: TMinor;
	projectFundShare: TMinor;
	reserveBps: number;
	reserveAmount: TMinor;
	distributableAmount: TMinor;
	investorShareBps: number;
	investorPoolAmount: TMinor;
	totalAverageCapital: TMinor;
	cashBalance: TMinor;
	minCashBalance: TMinor;
	deferredCarriedIn: TMinor;
	cashCapAmount: TMinor;
	payableAmount: TMinor;
	lossCarriedOut: TMinor;
};

/** The caller's own `investor.profit_sharing_lines` row of a period. */
export type TPeriodLine = {
	averageCapital: TMinor;
	shareAmount: TMinor;
	deferredIn: TMinor;
	deferredOut: TMinor;
	payableAmount: TMinor;
	status: TLineStatus;
	paidOn: string | null;
};

export type TProfitSharingEntry = {
	periodId: string;
	code: string;
	periodStart: string;
	periodEnd: string;
	status: TPeriodStatus;
	breakdown: TPeriodBreakdown;
	/** `null` when the investor had no capital line in the period. */
	line: TPeriodLine | null;
};

export type TLoanInstallment = {
	sequence: number;
	dueDate: string;
	principalAmount: TMinor;
	returnAmount: TMinor;
	totalAmount: TMinor;
	status: TInstallmentStatus;
	paidOn: string | null;
	/** Derived by the backend: scheduled and past due (Jakarta date). */
	overdue: boolean;
};

export type TLoanAgreement = {
	id: string;
	code: string;
	status: TAgreementStatus;
	signedOn: string | null;
	startsOn: string;
	principalAmount: TMinor;
	returnType: TLoanReturnType;
	returnRateBps: number | null;
	returnAmount: TMinor | null;
	installmentCount: number;
	firstDueDate: string | null;
	outstanding: TMinor;
};

export type TLoanEntry = { agreement: TLoanAgreement; installments: TLoanInstallment[] };

export type TSettlement = {
	id: string;
	code: string;
	contractValue: TMinor;
	projectCost: TMinor;
	margin: TMinor;
	marginShareBps: number;
	shareAmount: TMinor;
	principalAmount: TMinor;
	totalAmount: TMinor;
	status: TSettlementStatus;
	paidOn: string | null;
};

export type TProjectEntry = {
	agreementId: string;
	agreementCode: string;
	agreementStatus: TAgreementStatus;
	projectCode: string | null;
	projectTitle: string | null;
	committedAmount: TMinor;
	marginShareBps: number;
	/** Project module status value (`closed` once the project is finished). */
	projectStatus: string | null;
	settlement: TSettlement | null;
};

/** A published `investor.reports` row. */
export type TPortalReport = {
	id: string;
	code: string;
	title: string;
	periodYear: number;
	revenue: TMinor;
	profitAfterTax: TMinor;
	profitShared: TMinor;
	summary: string | null;
	publishedAt: TTimestamp;
};

export type TYearlyPoint = {
	year: number;
	deposits: TMinor;
	withdrawals: TMinor;
	profitShare: TMinor;
	loanReturn: TMinor;
	projectShare: TMinor;
};

/** `GET /me/dashboard?year=YYYY`. Only published profit-sharing periods appear. */
export type TPortalDashboard = {
	year: number;
	cards: TPortalCards;
	yearly: TYearlyPoint[];
	cumulative: Array<{ periodEnd: string; cumulativeReturn: TMinor }>;
	composition: { capital: TMinor; loan: TMinor; projectFund: TMinor };
	profitSharing: TProfitSharingEntry[];
	loans: TLoanEntry[];
	projects: TProjectEntry[];
	reports: TPortalReport[];
	history: TFundTransaction[];
};

/** `GET /me/devices` row (`investor.trusted_devices`, live and not revoked). */
export type TTrustedDevice = {
	id: string;
	label: string | null;
	verifiedAt: TTimestamp;
	lastUsedAt: TTimestamp | null;
	expiresAt: TTimestamp;
	/** True for the device whose cookie made this request. */
	current: boolean;
};

/** `POST /me/funds` (multipart). `amount` is minor units; `proof` is required for `in`. */
export type TFundRequestInput =
	| { direction: 'in'; amount: TMinor; transferDate: string; note: string | null; proof: File }
	| { direction: 'out'; amount: TMinor; note: string | null };

/* ------------------------------------------------------------------ *
 * Public invitation claim (same endpoints web-admin uses)
 * ------------------------------------------------------------------ */

/** `GET /invitations/claim/:token`. `phone` is sent for investor tokens (the investor row's phone, prefill). */
export type TClaimTarget = {
	email: string;
	name: string | null;
	type: 'app' | 'org' | 'investor';
	phone?: string | null;
};

/**
 * `POST /invitations/claim/:token` body for an investor: no personal-data
 * block (decision 12). The backend makes `personal` optional for `investor`.
 */
export type TInvestorClaimInput = { username: string; password: string; phone: string };
export type TClaimResult = { userId: string; organizationName: string | null; next: string };

/* ------------------------------------------------------------------ *
 * Transport
 * ------------------------------------------------------------------ */

/** Error key of the `investor-portal` guard when the device has no valid trust cookie (IV-9). */
export const DEVICE_UNVERIFIED_KEY = 'investor.portal.deviceUnverified';

/** A failed call, carrying the HTTP status (0 for a network failure) and the backend error key, if any. */
export class ApiError extends Error {
	readonly status: number;
	readonly key: string | null;

	constructor(message: string, status: number, key: string | null = null) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
		this.key = key;
	}
}

/** The device lost its trust (expired, revoked, password changed): the portal asks for a new code. */
export function isDeviceUnverified(error: unknown): boolean {
	return error instanceof ApiError && error.status === 403 && error.key === DEVICE_UNVERIFIED_KEY;
}

function baseHeaders(): Record<string, string> {
	return { 'Accept-Language': currentLanguage() };
}

async function send<T>(path: string, init?: RequestInit): Promise<T> {
	let response: Response;
	try {
		response = await fetch(`${API_URL}${path}`, {
			credentials: 'include',
			...init,
			headers: {
				...(typeof init?.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
				...baseHeaders(),
				...init?.headers,
			},
		});
	} catch (cause) {
		throw new ApiError(cause instanceof Error ? cause.message : 'Network error', 0);
	}
	const text = await response.text();
	let envelope: Partial<TApiResponse<unknown>> = {};
	try {
		envelope = text ? (JSON.parse(text) as TApiResponse<unknown>) : {};
	} catch {
		// Non-JSON body (proxy page): the status is all there is.
	}
	if (!response.ok) {
		const first = envelope.errors?.[0] as { message?: string; key?: string } | undefined;
		throw new ApiError(
			first?.message ?? envelope.message ?? `Request failed (${response.status})`,
			response.status,
			first?.key ?? null,
		);
	}
	return envelope as T;
}

async function getData<T>(path: string): Promise<T> {
	const envelope = await send<TApiResponse<T>>(path);
	if (envelope.data === null || envelope.data === undefined) {
		throw new ApiError(envelope.message ?? 'No data', 200);
	}
	return envelope.data;
}

async function sendData<T>(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
	const envelope = await send<TApiResponse<T>>(path, {
		method,
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	return envelope.data as T;
}

const query = (params: Record<string, string | number | undefined>) => {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value !== undefined && value !== '') search.set(key, String(value));
	}
	const text = search.toString();
	return text ? `?${text}` : '';
};

/* ------------------------------------------------------------------ *
 * Portal endpoints
 * ------------------------------------------------------------------ */

const KEY = 'investor-portal';

/** The access probe used by the route guard. Never retried: a 401/403 is the answer. */
export const portalStatusQueryOptions = queryOptions({
	queryKey: [KEY, 'status'] as const,
	queryFn: () => getData<TPortalStatus>(`${PORTAL_PREFIX}/me/status`),
	staleTime: 60_000,
	retry: false,
});

export const requestDeviceChallenge = () =>
	sendData<TDeviceChallenge>('POST', `${PORTAL_PREFIX}/device/challenge`);

export const verifyDevice = (input: TDeviceVerifyInput) =>
	sendData<{ verified: true }>('POST', `${PORTAL_PREFIX}/device/verify`, input);

export const portalMeQueryOptions = queryOptions({
	queryKey: [KEY, 'me'] as const,
	queryFn: () => getData<TPortalMe>(`${PORTAL_PREFIX}/me`),
});

export const portalDashboardQueryOptions = (year: number) =>
	queryOptions({
		queryKey: [KEY, 'dashboard', year] as const,
		queryFn: () => getData<TPortalDashboard>(`${PORTAL_PREFIX}/me/dashboard${query({ year })}`),
	});

export const portalFundsQueryOptions = (page = 1, limit = 20) =>
	queryOptions({
		queryKey: [KEY, 'funds', page, limit] as const,
		queryFn: () => send<TApiPaginatedResponse<TFundTransaction>>(`${PORTAL_PREFIX}/me/funds${query({ page, limit })}`),
	});

/** Multipart: the JSON helper cannot carry the proof file. */
export async function submitFundRequest(input: TFundRequestInput): Promise<TFundTransaction> {
	const form = new FormData();
	form.set('direction', input.direction);
	form.set('amount', String(input.amount));
	if (input.note) form.set('note', input.note);
	if (input.direction === 'in') {
		form.set('transferDate', input.transferDate);
		form.set('proof', input.proof);
	}
	const envelope = await send<TApiResponse<TFundTransaction>>(`${PORTAL_PREFIX}/me/funds`, {
		method: 'POST',
		body: form,
	});
	return envelope.data as TFundTransaction;
}

export const cancelFundRequest = (id: string) =>
	sendData<TFundTransaction>('POST', `${PORTAL_PREFIX}/me/funds/${id}/cancel`);

export const portalReportsQueryOptions = queryOptions({
	queryKey: [KEY, 'reports'] as const,
	queryFn: () => getData<TPortalReport[]>(`${PORTAL_PREFIX}/me/reports`),
});

export const portalDevicesQueryOptions = queryOptions({
	queryKey: [KEY, 'devices'] as const,
	queryFn: () => getData<TTrustedDevice[]>(`${PORTAL_PREFIX}/me/devices`),
});

export const revokeDevice = (id: string) => sendData<unknown>('DELETE', `${PORTAL_PREFIX}/me/devices/${id}`);

/** Path (relative to the API) of the yearly export; fetched with the cookie by `downloadFile`. */
export const portalExportPath = (format: 'pdf' | 'xlsx', year: number) =>
	`${PORTAL_PREFIX}/me/export.${format}${query({ year })}`;

/** Every cached portal query; dropped on sign-out so the next user starts clean. */
export const PORTAL_QUERY_KEY = [KEY] as const;

/* ------------------------------------------------------------------ *
 * Public endpoints (no session yet)
 * ------------------------------------------------------------------ */

/** `GET /companies/branding` (existing, public): login screen name and image. */
export type TCompanyBranding = { name: string | null; onboardingUrl: string | null };

export const companyBrandingQueryOptions = queryOptions({
	queryKey: ['company-branding'] as const,
	queryFn: () => getData<TCompanyBranding>('/companies/branding'),
	staleTime: 300_000,
	retry: false,
});

export const resolveClaimToken = (token: string) =>
	getData<TClaimTarget>(`/invitations/claim/${encodeURIComponent(token)}`);

export const claimInvestorInvitation = (token: string, input: TInvestorClaimInput) =>
	sendData<TClaimResult>('POST', `/invitations/claim/${encodeURIComponent(token)}`, input);

/** Username availability; `null` when the check itself failed. */
export async function isUsernameAvailable(username: string): Promise<boolean | null> {
	try {
		const data = await getData<{ username: string; available: boolean }>(
			`/username-availability${query({ username })}`,
		);
		return data.available;
	} catch {
		return null;
	}
}
