import type { TApiPaginatedResponse, TPaginationMeta } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';

import { currentLanguage } from '@/i18n';
import { API_URL } from './api-url';
import { networkError, readEnvelope } from './api-error';
import { organizationHeaders } from './organization-store';

/**
 * API client and every request/response type of the investor admin pages
 * (ERP-0254, M11-5/M11-6, routes `/investors/*`).
 *
 * @remarks
 * The backend is built in parallel against the shared spec ("Part B1" +
 * "Part B2"), so every investor type the web-admin assumes lives in this one
 * file and can be reconciled against the backend contracts in one place.
 *
 * - Company-wide data (ADR-0033, no `organization_id`); the organization
 *   header is still sent because finance and payment calls need it.
 * - Money is integer IDR minor units; dates are Jakarta business dates
 *   `YYYY-MM-DD`; percentages are basis points (30% = 3000).
 * - Permissions gate every call server-side; the UI only hides what it knows
 *   will fail.
 */

/* ------------------------------------------------------------------------ *
 * Vocabularies (mirror `investor.schema.ts`)
 * ------------------------------------------------------------------------ */

export const INVESTOR_STATUSES = ['active', 'inactive'] as const;
export type TInvestorStatus = (typeof INVESTOR_STATUSES)[number];

export const PORTAL_STATUSES = ['none', 'invited', 'active'] as const;
export type TPortalStatus = (typeof PORTAL_STATUSES)[number];

export const AGREEMENT_KINDS = ['capital', 'loan', 'project_fund'] as const;
export type TAgreementKind = (typeof AGREEMENT_KINDS)[number];

export const AGREEMENT_STATUSES = ['draft', 'active', 'completed', 'cancelled'] as const;
export type TAgreementStatus = (typeof AGREEMENT_STATUSES)[number];

export const LOAN_RETURN_TYPES = ['percent_per_year', 'fixed_amount'] as const;
export type TLoanReturnType = (typeof LOAN_RETURN_TYPES)[number];

export const FUND_DIRECTIONS = ['in', 'out'] as const;
export type TFundDirection = (typeof FUND_DIRECTIONS)[number];

export const FUND_SOURCES = ['initial', 'portal_request', 'owner_entry'] as const;
export type TFundSource = (typeof FUND_SOURCES)[number];

export const FUND_STATUSES = ['submitted', 'approved', 'received', 'paid', 'rejected', 'cancelled'] as const;
export type TFundStatus = (typeof FUND_STATUSES)[number];

export const INSTALLMENT_STATUSES = ['scheduled', 'paid', 'cancelled'] as const;
export type TInstallmentStatus = (typeof INSTALLMENT_STATUSES)[number];

export const PROFIT_SHARING_FREQUENCIES = ['monthly', 'quarterly', 'semiannual', 'annual'] as const;
export type TProfitSharingFrequency = (typeof PROFIT_SHARING_FREQUENCIES)[number];

export const PERIOD_STATUSES = ['draft', 'approved', 'paid', 'cancelled'] as const;
export type TPeriodStatus = (typeof PERIOD_STATUSES)[number];

export const LINE_STATUSES = ['pending', 'paid', 'skipped'] as const;
export type TLineStatus = (typeof LINE_STATUSES)[number];

export const SETTLEMENT_STATUSES = ['draft', 'approved', 'paid', 'cancelled'] as const;
export type TSettlementStatus = (typeof SETTLEMENT_STATUSES)[number];

export const REPORT_STATUSES = ['draft', 'published', 'withdrawn'] as const;
export type TReportStatus = (typeof REPORT_STATUSES)[number];

/** Payment methods offered for an investor payout (`payment.payNow`). */
export const INVESTOR_PAYMENT_METHODS = ['bank_transfer', 'cash', 'cheque'] as const;
export type TInvestorPaymentMethod = (typeof INVESTOR_PAYMENT_METHODS)[number];

/** Invitation statuses of `auth.user_invitations`. */
export type TInvitationStatus = 'pending' | 'accepted' | 'cancelled' | 'expired';

/* ------------------------------------------------------------------------ *
 * Basis points (percent fields)
 * ------------------------------------------------------------------------ */

/**
 * Parses a typed percentage into integer basis points: `"30"` → 3000,
 * `"12,5"` → 1250, `"0.25"` → 25.
 *
 * @remarks
 * String arithmetic, never a float multiply, so `"0.29"` is exactly 29.
 * Accepts at most two decimals (one basis point); anything else, a blank
 * value, or a value above `max` returns `null`.
 */
export function percentToBps(value: string, max = 10_000): number | null {
	const text = value.trim().replace(',', '.');
	const match = /^(\d{1,5})(?:\.(\d{0,2}))?$/.exec(text);
	if (!match) return null;
	const whole = Number(match[1]);
	const fraction = Number((match[2] ?? '').padEnd(2, '0'));
	const bps = whole * 100 + fraction;
	return bps > max ? null : bps;
}

/** Basis points back to the typed form: 3000 → `"30"`, 1250 → `"12.5"`. */
export function bpsToPercent(bps: number): string {
	const whole = Math.trunc(bps / 100);
	const fraction = String(bps % 100).padStart(2, '0').replace(/0+$/, '');
	return fraction ? `${whole}.${fraction}` : String(whole);
}

/** Basis points for display: 3000 → "30%", 1250 → "12,5%" (id) / "12.5%" (en). */
export function formatBps(bps: number | null | undefined, language?: string): string {
	if (bps == null) return '—';
	const text = bpsToPercent(bps);
	return `${language === 'en' ? text : text.replace('.', ',')}%`;
}

/* ------------------------------------------------------------------------ *
 * Periods (G11)
 * ------------------------------------------------------------------------ */

const PERIOD_MONTHS: Record<TProfitSharingFrequency, number> = {
	monthly: 1,
	quarterly: 3,
	semiannual: 6,
	annual: 12,
};

/**
 * First day of the next calendar period of `frequency` after `today`
 * (`YYYY-MM-DD`): the date a new settings version takes effect (G11).
 *
 * @remarks
 * Mirrors the server rule so the form can show the date before saving; the
 * server's `nextEffectiveFrom` wins when it is present.
 */
export function nextPeriodStart(today: string, frequency: TProfitSharingFrequency): string {
	const [year, month] = today.split('-').map(Number) as [number, number];
	const size = PERIOD_MONTHS[frequency];
	// Zero-based month index of the start of the current period, then one period on.
	const currentStart = Math.floor((month - 1) / size) * size;
	const next = currentStart + size;
	const nextYear = year + Math.floor(next / 12);
	const nextMonth = (next % 12) + 1;
	return `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;
}

/* ------------------------------------------------------------------------ *
 * Types — Part B1 (core)
 * ------------------------------------------------------------------------ */

/** Row of `GET /investors`. */
export type TInvestorListItem = {
	id: string;
	code: string;
	name: string;
	email: string;
	phone: string | null;
	status: TInvestorStatus;
	userId: string | null;
	portalStatus: TPortalStatus;
	/** Received capital minus paid withdrawals (minor units). */
	capitalBalance: number;
	loanOutstanding: number;
	projectFundActive: number;
	createdAt: string;
};

/** The investor's portal invitation, `null` when none was sent. */
export type TInvestorInvitation = {
	id: string;
	status: TInvitationStatus;
	expiresAt: string;
	deliveryFailed: boolean;
};

/** `GET /investors/:id`. */
export type TInvestorDetail = TInvestorListItem & {
	taxId: string | null;
	address: string | null;
	bankName: string | null;
	bankAccountNumber: string | null;
	bankAccountHolder: string | null;
	notes: string | null;
	capitalAgreementId: string | null;
	invitation: TInvestorInvitation | null;
};

/** `GET /investors/summary` (owner dashboard card). */
export type TInvestorSummary = {
	capitalTotal: number;
	loanOutstanding: number;
	projectFundActive: number;
	pendingRequests: number;
	installmentsDue7d: number;
	installmentsOverdue: number;
};

/** Editable profile fields (`POST /investors`, `PATCH /investors/:id`). */
export type TInvestorProfileInput = {
	name: string;
	email: string;
	phone: string | null;
	taxId: string | null;
	address: string | null;
	bankName: string | null;
	bankAccountNumber: string | null;
	bankAccountHolder: string | null;
	notes: string | null;
};

/** Body of `POST /investors`: profile + initial capital (one transaction). */
export type TInvestorCreateInput = TInvestorProfileInput & {
	initialCapital: {
		amount: number;
		effectiveDate: string;
		cashBankAccountId: string;
		proofDocumentId?: string | null;
		note?: string | null;
	};
	sendInvitation: boolean;
};

export type TInvestorUpdateInput = Partial<TInvestorProfileInput>;

/** `GET /investors/agreements` row. */
export type TAgreement = {
	id: string;
	code: string;
	investorId: string;
	investorName: string;
	investorCode?: string;
	kind: TAgreementKind;
	status: TAgreementStatus;
	signedOn: string | null;
	startsOn: string;
	endsOn: string | null;
	principalAmount: number | null;
	returnType: TLoanReturnType | null;
	returnRateBps: number | null;
	returnAmount: number | null;
	installmentCount: number | null;
	firstDueDate: string | null;
	projectId: string | null;
	projectCode: string | null;
	projectTitle: string | null;
	committedAmount: number | null;
	marginShareBps: number | null;
	notes: string | null;
	approvedAt: string | null;
	cancelledAt: string | null;
	cancelReason: string | null;
	createdAt: string;
	/** Money received on this agreement (minor units). */
	receivedAmount: number;
	/** Loans: principal not yet repaid; `null` for other kinds. */
	outstanding: number | null;
};

/** Loan terms, shared by the schedule preview and the loan draft. */
export type TLoanTerms = {
	principalAmount: number;
	returnType: TLoanReturnType;
	returnRateBps?: number | null;
	returnAmount?: number | null;
	installmentCount: number;
	firstDueDate: string;
};

/** `POST /investors/agreements/preview-schedule` row (`buildFlatLoanSchedule`). */
export type TScheduleRow = {
	sequence: number;
	dueDate: string;
	principalAmount: number;
	returnAmount: number;
	totalAmount: number;
};

export type TLoanAgreementInput = TLoanTerms & {
	kind: 'loan';
	investorId: string;
	signedOn: string;
	notes?: string | null;
};

export type TProjectFundAgreementInput = {
	kind: 'project_fund';
	investorId: string;
	signedOn: string;
	projectId: string;
	committedAmount: number;
	marginShareBps: number;
	notes?: string | null;
};

export type TAgreementInput = TLoanAgreementInput | TProjectFundAgreementInput;

/** `POST /investors/agreements/:id/activate`: the money was received. */
export type TAgreementActivateInput = {
	effectiveDate: string;
	cashBankAccountId: string;
	proofDocumentId?: string | null;
};

/** `GET /investors/agreements/:id/installments` row. */
export type TInstallment = {
	id: string;
	agreementId: string;
	sequence: number;
	dueDate: string;
	principalAmount: number;
	returnAmount: number;
	totalAmount: number;
	status: TInstallmentStatus;
	paidOn: string | null;
	/** Derived: scheduled and past due. */
	overdue: boolean;
};

/** `GET /investors/funds` row. */
export type TFundTransaction = {
	id: string;
	code: string;
	investorId: string;
	investorName: string;
	investorCode: string;
	agreementId: string;
	agreementKind: TAgreementKind;
	direction: TFundDirection;
	source: TFundSource;
	amount: number;
	status: TFundStatus;
	transferDate: string | null;
	effectiveDate: string | null;
	proofDocumentId: string | null;
	cashBankAccountId: string | null;
	note: string | null;
	rejectionReason: string | null;
	decidedAt: string | null;
	createdAt: string;
};

/** `POST /investors/funds`: an owner entry (deposit received now, or withdrawal approved now). */
export type TOwnerFundInput =
	| {
			investorId: string;
			direction: 'in';
			amount: number;
			effectiveDate: string;
			cashBankAccountId: string;
			proofDocumentId?: string | null;
			note?: string | null;
	  }
	| { investorId: string; direction: 'out'; amount: number; note?: string | null };

/** `POST /investors/funds/:id/approve`: a deposit names where the money landed; a withdrawal sends `{}`. */
export type TFundApproveInput = { effectiveDate: string; cashBankAccountId: string } | Record<string, never>;

/** Body of every investor payout (`.../pay`). */
export type TInvestorPayInput = {
	paymentDate: string;
	cashBankAccountId: string;
	paymentMethod: TInvestorPaymentMethod;
	referenceNumber?: string | null;
};

/** Installment due for payment, with its investor and loan. */
export type TPayableInstallment = TInstallment & {
	investorId: string;
	investorName: string;
	investorCode: string;
	agreementCode: string;
};

/** `GET /investors/payables`. */
export type TInvestorPayables = {
	withdrawals: TFundTransaction[];
	installments: TPayableInstallment[];
	profitShares: TPayableProfitShare[];
	settlements: TProjectSettlement[];
};

/* ------------------------------------------------------------------------ *
 * Types — Part B2 (profit sharing, settlements, reports)
 * ------------------------------------------------------------------------ */

export type TProfitSharingSettings = {
	id: string;
	effectiveFrom: string;
	frequency: TProfitSharingFrequency;
	investorShareBps: number;
	reserveBps: number;
	minCashBalance: number;
	note: string | null;
	createdAt: string;
};

/** `GET /investors/profit-sharing/settings`. */
export type TProfitSharingSettingsState = {
	/** Newest first. */
	versions: TProfitSharingSettings[];
	current: TProfitSharingSettings | null;
	/** Effective date a new version would get, per frequency. */
	nextEffectiveFrom: Partial<Record<TProfitSharingFrequency, string>>;
};

export type TProfitSharingSettingsInput = {
	frequency: TProfitSharingFrequency;
	investorShareBps: number;
	reserveBps: number;
	minCashBalance: number;
	note?: string | null;
};

/** One profit-sharing period with every breakdown step (G6–G12). */
export type TProfitSharingPeriod = {
	id: string;
	code: string;
	settingsId: string;
	frequency: TProfitSharingFrequency;
	periodStart: string;
	periodEnd: string;
	investorShareBps: number;
	reserveBps: number;
	minCashBalance: number;
	profitBeforeTax: number;
	incomeTax: number;
	profitAfterTax: number;
	lossCarriedIn: number;
	projectFundShare: number;
	reserveAmount: number;
	distributableAmount: number;
	investorPoolAmount: number;
	totalAverageCapital: number;
	cashBalance: number;
	deferredCarriedIn: number;
	cashCapAmount: number;
	payableAmount: number;
	lossCarriedOut: number;
	status: TPeriodStatus;
	calculatedAt: string | null;
	approvedAt: string | null;
	publishedAt: string | null;
	paidAt: string | null;
	cancelledAt: string | null;
	cancelReason: string | null;
	createdAt: string;
};

/** One investor's part of a period. */
export type TProfitSharingLine = {
	id: string;
	periodId: string;
	investorId: string;
	investorName: string;
	investorCode: string;
	averageCapital: number;
	shareAmount: number;
	deferredIn: number;
	deferredOut: number;
	payableAmount: number;
	status: TLineStatus;
	paidOn: string | null;
};

/** A pending line in the payables list, with its period. */
export type TPayableProfitShare = TProfitSharingLine & {
	periodCode: string;
	periodStart: string;
	periodEnd: string;
};

/** `GET /investors/profit-sharing/lines` row: a line with its period (drafts included, cancelled periods left out). */
export type TProfitShareLineRow = TPayableProfitShare & {
	periodStatus: TPeriodStatus;
	/** When the period was shown in the investor portal, `null` before. */
	publishedAt: string | null;
};

/** `GET /investors/profit-sharing/periods/:id`. */
export type TProfitSharingPeriodDetail = TProfitSharingPeriod & {
	lines: TProfitSharingLine[];
	/** Project-fund settlements whose share was deducted in this period. */
	settlements: TProjectSettlement[];
};

/** `GET /investors/profit-sharing/periods/available` entry. */
export type TAvailablePeriod = {
	periodStart: string;
	periodEnd: string;
	frequency: TProfitSharingFrequency;
	/** Every month of the period with its closing lock (`YYYY-MM`). */
	months: { month: string; locked: boolean }[];
	/** True when every month is locked. */
	computable: boolean;
};

export type TProjectSettlement = {
	id: string;
	code: string;
	agreementId: string;
	agreementCode?: string;
	investorId: string;
	investorName: string;
	investorCode?: string;
	projectId: string | null;
	projectCode: string | null;
	projectTitle: string | null;
	contractValue: number;
	projectCost: number;
	margin: number;
	marginShareBps: number;
	shareAmount: number;
	principalAmount: number;
	totalAmount: number;
	status: TSettlementStatus;
	periodId: string | null;
	approvedAt: string | null;
	paidOn: string | null;
	cancelReason: string | null;
	createdAt: string;
};

/** `GET /investors/project-settlements/ready` row: a closed project with a live fund. */
export type TReadySettlement = {
	agreementId: string;
	agreementCode: string;
	investorId: string;
	investorName: string;
	projectId: string;
	projectCode: string;
	projectTitle: string;
	committedAmount: number;
	receivedAmount: number;
	marginShareBps: number;
	contractValue: number;
	projectCost: number;
	margin: number;
	shareAmount: number;
	principalAmount: number;
	totalAmount: number;
};

export type TInvestorReport = {
	id: string;
	code: string;
	title: string;
	periodYear: number;
	revenue: number;
	profitAfterTax: number;
	profitShared: number;
	summary: string | null;
	status: TReportStatus;
	publishedAt: string | null;
	createdAt: string;
	/** Months of the year not locked yet, left out of the figures (`YYYY-MM`). */
	missingMonths?: string[];
};

export type TInvestorReportInput = { periodYear: number; title: string; summary?: string | null };
export type TInvestorReportPatch = { title?: string; summary?: string | null; refresh?: boolean };

/* ------------------------------------------------------------------------ *
 * Transport
 * ------------------------------------------------------------------------ */

type TPaginated<T> = { rows: T[]; pagination: TPaginationMeta };

function headers(json: boolean): Record<string, string> {
	return {
		...organizationHeaders(),
		'Accept-Language': currentLanguage(),
		...(json ? { 'Content-Type': 'application/json' } : {}),
	};
}

/** Sends one request; failures become an `ApiError` (field errors kept, RF-17). */
async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ data: T; envelope: unknown }> {
	let response: Response;
	try {
		response = await fetch(`${API_URL}${path}`, {
			method: init.method ?? 'GET',
			credentials: 'include',
			headers: headers(init.body !== undefined),
			body: init.body === undefined ? undefined : JSON.stringify(init.body),
		});
	} catch (cause) {
		throw networkError(cause);
	}
	const envelope = await readEnvelope<T>(response);
	return { data: envelope.data as T, envelope };
}

const get = async <T>(path: string) => (await call<T>(path)).data;
const send = async <T>(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown) =>
	(await call<T>(path, { method, body })).data;

async function getPaginated<T>(path: string): Promise<TPaginated<T>> {
	const { envelope } = await call<T[]>(path);
	const paginated = envelope as TApiPaginatedResponse<T>;
	return { rows: paginated.data, pagination: paginated.pagination };
}

/** Query string of the defined params only. */
function qs(params: Record<string, string | number | boolean | undefined | null>): string {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
	}
	const text = search.toString();
	return text ? `?${text}` : '';
}

/** Root of every investor query key: one invalidation refreshes the module. */
export const INVESTOR_KEY = ['investors'] as const;

/* ------------------------------------------------------------------------ *
 * Investors
 * ------------------------------------------------------------------------ */

export type TInvestorListParams = { page: number; limit: number; search?: string; status?: TInvestorStatus };

export function investorsQueryOptions(params: TInvestorListParams) {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'list', params],
		queryFn: () => getPaginated<TInvestorListItem>(`/investors${qs(params)}`),
	});
}

export function investorSummaryQueryOptions() {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'summary'],
		queryFn: () => get<TInvestorSummary>('/investors/summary'),
	});
}

export function investorQueryOptions(id: string) {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'detail', id],
		queryFn: () => get<TInvestorDetail>(`/investors/${id}`),
	});
}

export const createInvestor = (input: TInvestorCreateInput) => send<TInvestorDetail>('/investors', 'POST', input);
export const updateInvestor = (id: string, input: TInvestorUpdateInput) =>
	send<TInvestorDetail>(`/investors/${id}`, 'PATCH', input);
export const deactivateInvestor = (id: string, reason: string) =>
	send<TInvestorDetail>(`/investors/${id}/deactivate`, 'POST', { reason });
export const activateInvestor = (id: string) => send<TInvestorDetail>(`/investors/${id}/activate`, 'POST', {});
export const sendInvestorInvitation = (id: string) =>
	send<TInvestorInvitation>(`/investors/${id}/invitation`, 'POST', {});
export const cancelInvestorInvitation = (id: string) => send<null>(`/investors/${id}/invitation`, 'DELETE');

/* ------------------------------------------------------------------------ *
 * Agreements and installments
 * ------------------------------------------------------------------------ */

export type TAgreementListParams = {
	page: number;
	limit: number;
	investorId?: string;
	kind?: TAgreementKind;
	status?: TAgreementStatus;
};

export function agreementsQueryOptions(params: TAgreementListParams) {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'agreements', params],
		queryFn: () => getPaginated<TAgreement>(`/investors/agreements${qs(params)}`),
	});
}

export const previewLoanSchedule = (terms: TLoanTerms) =>
	send<TScheduleRow[]>('/investors/agreements/preview-schedule', 'POST', terms);
export const createAgreement = (input: TAgreementInput) => send<TAgreement>('/investors/agreements', 'POST', input);
export const activateAgreement = (id: string, input: TAgreementActivateInput) =>
	send<TAgreement>(`/investors/agreements/${id}/activate`, 'POST', input);
export const cancelAgreement = (id: string, reason: string) =>
	send<TAgreement>(`/investors/agreements/${id}/cancel`, 'POST', { reason });

export function installmentsQueryOptions(agreementId: string) {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'installments', agreementId],
		queryFn: () => get<TInstallment[]>(`/investors/agreements/${agreementId}/installments`),
	});
}

/* ------------------------------------------------------------------------ *
 * Funds, requests and payables
 * ------------------------------------------------------------------------ */

export type TFundListParams = {
	page: number;
	limit: number;
	investorId?: string;
	status?: TFundStatus;
	direction?: TFundDirection;
	source?: TFundSource;
};

export function fundsQueryOptions(params: TFundListParams) {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'funds', params],
		queryFn: () => getPaginated<TFundTransaction>(`/investors/funds${qs(params)}`),
	});
}

export const createOwnerFund = (input: TOwnerFundInput) => send<TFundTransaction>('/investors/funds', 'POST', input);
export const approveFund = (id: string, input: TFundApproveInput) =>
	send<TFundTransaction>(`/investors/funds/${id}/approve`, 'POST', input);
export const rejectFund = (id: string, reason: string) =>
	send<TFundTransaction>(`/investors/funds/${id}/reject`, 'POST', { reason });

export function payablesQueryOptions() {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'payables'],
		queryFn: () => get<TInvestorPayables>('/investors/payables'),
	});
}

/** What a payout pays; each kind has its own route. */
export type TPayableKind = 'withdrawal' | 'installment' | 'profit_share' | 'settlement';

const PAY_PATH: Record<TPayableKind, (id: string) => string> = {
	withdrawal: (id) => `/investors/funds/${id}/pay`,
	installment: (id) => `/investors/installments/${id}/pay`,
	profit_share: (id) => `/investors/profit-sharing/lines/${id}/pay`,
	settlement: (id) => `/investors/project-settlements/${id}/pay`,
};

/** The route a payout of `kind` posts to (exported for the dialog test). */
export const payPath = (kind: TPayableKind, id: string) => PAY_PATH[kind](id);

export const payInvestorPayable = (kind: TPayableKind, id: string, input: TInvestorPayInput) =>
	send<unknown>(payPath(kind, id), 'POST', input);

/* ------------------------------------------------------------------------ *
 * Profit sharing
 * ------------------------------------------------------------------------ */

export function profitSharingSettingsQueryOptions() {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'profit-sharing', 'settings'],
		queryFn: () => get<TProfitSharingSettingsState>('/investors/profit-sharing/settings'),
	});
}

export const createProfitSharingSettings = (input: TProfitSharingSettingsInput) =>
	send<TProfitSharingSettings>('/investors/profit-sharing/settings', 'POST', input);

export function periodsQueryOptions(params: { page: number; limit: number; status?: TPeriodStatus }) {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'profit-sharing', 'periods', params],
		queryFn: () => getPaginated<TProfitSharingPeriod>(`/investors/profit-sharing/periods${qs(params)}`),
	});
}

export function availablePeriodsQueryOptions() {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'profit-sharing', 'available'],
		queryFn: () => get<TAvailablePeriod[]>('/investors/profit-sharing/periods/available'),
	});
}

export function periodQueryOptions(id: string) {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'profit-sharing', 'period', id],
		queryFn: () => get<TProfitSharingPeriodDetail>(`/investors/profit-sharing/periods/${id}`),
	});
}

export type TProfitShareLineParams = { page: number; limit: number; investorId?: string; status?: TLineStatus };

/** One investor's lines across periods (the investor's "profit sharing" tab). */
export function profitShareLinesQueryOptions(params: TProfitShareLineParams) {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'profit-sharing', 'lines', params],
		queryFn: () => getPaginated<TProfitShareLineRow>(`/investors/profit-sharing/lines${qs(params)}`),
	});
}

export const calculatePeriod = (periodStart: string) =>
	send<TProfitSharingPeriodDetail>('/investors/profit-sharing/periods', 'POST', { periodStart });
export const recalculatePeriod = (id: string) =>
	send<TProfitSharingPeriodDetail>(`/investors/profit-sharing/periods/${id}/recalculate`, 'POST', {});
export const approvePeriod = (id: string) =>
	send<TProfitSharingPeriodDetail>(`/investors/profit-sharing/periods/${id}/approve`, 'POST', {});
export const publishPeriod = (id: string) =>
	send<TProfitSharingPeriodDetail>(`/investors/profit-sharing/periods/${id}/publish`, 'POST', {});
export const cancelPeriod = (id: string, reason: string) =>
	send<TProfitSharingPeriodDetail>(`/investors/profit-sharing/periods/${id}/cancel`, 'POST', { reason });

/* ------------------------------------------------------------------------ *
 * Project-fund settlements
 * ------------------------------------------------------------------------ */

export function readySettlementsQueryOptions() {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'settlements', 'ready'],
		queryFn: () => get<TReadySettlement[]>('/investors/project-settlements/ready'),
	});
}

export function settlementsQueryOptions(params: { page: number; limit: number; status?: TSettlementStatus }) {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'settlements', 'list', params],
		queryFn: () => getPaginated<TProjectSettlement>(`/investors/project-settlements${qs(params)}`),
	});
}

export const createSettlement = (agreementId: string) =>
	send<TProjectSettlement>('/investors/project-settlements', 'POST', { agreementId });
export const approveSettlement = (id: string) =>
	send<TProjectSettlement>(`/investors/project-settlements/${id}/approve`, 'POST', {});
export const cancelSettlement = (id: string, reason: string) =>
	send<TProjectSettlement>(`/investors/project-settlements/${id}/cancel`, 'POST', { reason });

/* ------------------------------------------------------------------------ *
 * Reports
 * ------------------------------------------------------------------------ */

export function investorReportsQueryOptions(params: { page: number; limit: number }) {
	return queryOptions({
		queryKey: [...INVESTOR_KEY, 'reports', params],
		queryFn: () => getPaginated<TInvestorReport>(`/investors/reports${qs(params)}`),
	});
}

export const createInvestorReport = (input: TInvestorReportInput) =>
	send<TInvestorReport>('/investors/reports', 'POST', input);
export const updateInvestorReport = (id: string, input: TInvestorReportPatch) =>
	send<TInvestorReport>(`/investors/reports/${id}`, 'PATCH', input);
export const publishInvestorReport = (id: string) =>
	send<TInvestorReport>(`/investors/reports/${id}/publish`, 'POST', {});
export const withdrawInvestorReport = (id: string) =>
	send<TInvestorReport>(`/investors/reports/${id}/withdraw`, 'POST', {});
