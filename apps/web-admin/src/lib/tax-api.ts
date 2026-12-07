import type {
	TApiPaginatedResponse,
	TApiResponse,
	TPaginationResult,
} from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { organizationHeaders as organizationOnlyHeaders } from './organization-store';
import { fetchOrNetworkError } from '@/lib/network-error';

/**
 * Organization header plus `Accept-Language`, so tax errors (for example an
 * overlapping rate period) come back in the UI language (M10-1-F1).
 */
function organizationHeaders(): Record<string, string> {
	return { ...organizationOnlyHeaders(), 'Accept-Language': currentLanguage() };
}

/**
 * API client for the tax module (`/taxes*`, ERP-0016; split out of accounting by ADR-0024).
 *
 * @remarks
 * Tenant scope comes from the caller's active organization server-side.
 * `tax:*` permissions gate every call; the UI only hides controls it knows
 * will fail. Money fields are integer minor units (rupiah × 100).
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';



async function request<T>(path: string, init?: RequestInit): Promise<TApiResponse<T>> {
	const response = await fetchOrNetworkError(`${API_URL}${path}`, {
		credentials: 'include',
		headers: {
			...organizationHeaders(),
			...(init?.body != null ? { 'Content-Type': 'application/json' } : {}),
		},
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

async function getData<T>(path: string): Promise<T> {
	const envelope = await request<T>(path);
	return envelope.data as T;
}

async function sendData<T>(
	path: string,
	method: 'POST' | 'PATCH' | 'DELETE',
	body?: unknown,
): Promise<T> {
	const envelope = await request<T>(path, {
		method,
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	return envelope.data as T;
}

async function getDataPaginated<T>(path: string): Promise<TPaginationResult<T>> {
	const envelope = (await request<T[]>(path)) as TApiPaginatedResponse<T>;
	return { meta: envelope.pagination, data: envelope.data };
}

/* ------------------------------ tax types ------------------------------ */

/**
 * Tax kinds the server accepts (`TAX_TYPE_KINDS` in the backend tax schema,
 * M10-1). `ppn_input` / `ppn_output` are the two PPN directions.
 */
export const TAX_TYPE_KINDS = ['ppn', 'pph', 'ppn_input', 'ppn_output', 'other'] as const;
export type TTaxTypeKind = (typeof TAX_TYPE_KINDS)[number];

/** Tax bases the server accepts (`TAX_BASE_TYPES`). */
export const TAX_BASE_TYPES = ['gross', 'net', 'specific'] as const;
export type TTaxBaseType = (typeof TAX_BASE_TYPES)[number];

export type TTaxType = {
	id: string;
	organizationId: string | null;
	code: string;
	name: string;
	taxType: TTaxTypeKind;
	rate: string;
	baseType: TTaxBaseType;
	isInclusive: boolean;
	effectiveFrom: string;
	effectiveTo: string | null;
	isActive: boolean;
	/**
	 * Locked (M10-1): already in force or referenced by a record, withholding,
	 * receipt or payment. Rate, base and inclusive flag are then read-only.
	 */
	inUse: boolean;
};

/** Body of `POST /taxes`. */
export type TTaxTypeCreateInput = {
	code: string;
	name: string;
	taxType: TTaxTypeKind;
	rate: string;
	baseType: TTaxBaseType;
	isInclusive: boolean;
	effectiveFrom: string;
	effectiveTo: string | null;
	isActive: boolean;
};

/** Body of `PATCH /taxes/:id`: code, kind and start date are not editable. */
export type TTaxTypePatch = Partial<{
	name: string;
	rate: string;
	baseType: TTaxBaseType;
	isInclusive: boolean;
	effectiveTo: string | null;
	isActive: boolean;
}>;

export type TTaxTypeListParams = { page: number; limit: number };

export function taxTypesQueryOptions(params: TTaxTypeListParams) {
	const search = new URLSearchParams({
		page: String(params.page),
		limit: String(params.limit),
	});
	return queryOptions({
		queryKey: ['tax-types', params],
		queryFn: () => getDataPaginated<TTaxType>(`/taxes?${search.toString()}`),
	});
}

export function createTaxType(input: TTaxTypeCreateInput) {
	return sendData<TTaxType>('/taxes', 'POST', input);
}

export function updateTaxType(id: string, input: TTaxTypePatch) {
	return sendData<TTaxType>(`/taxes/${id}`, 'PATCH', input);
}

export function deleteTaxType(id: string) {
	return sendData<{ removed: boolean }>(`/taxes/${id}`, 'DELETE');
}

/* ------------------------------- recap --------------------------------- */

export type TRecapLine = {
	taxRecordId: string;
	taxTypeId: string;
	code: string;
	taxableBase: number;
	taxAmount: number;
	correctionTotal: number;
	netPayable: number;
	filingStatus: string;
	/** Tax type code and kind (M10-11). */
	taxCode: string | null;
	taxKind: string | null;
	/** Sum of posted deposits; deposits before M10-11 are not counted. */
	paid: number;
	/** Owed (net payable) minus paid; 0 for kinds never deposited. */
	remaining: number;
	paymentStatus: TRecapPaymentStatus;
	payments: TRecapPayment[];
};

/** Payment state of a recap line (M10-11). */
export const RECAP_PAYMENT_STATUSES = ['unpaid', 'partial', 'paid', 'not_payable'] as const;
export type TRecapPaymentStatus = (typeof RECAP_PAYMENT_STATUSES)[number];

/** One tax deposit under a recap line (M10-11). */
export type TRecapPayment = {
	id: string;
	amount: number;
	paymentDate: string;
	reference: string;
	status: 'posted' | 'reversed';
	reversalReason: string | null;
	cashBankTransactionId: string | null;
};

/** Filing statuses whose recap may be paid (M10-11): a draft is not final. */
export const PAYABLE_FILING_STATUSES = ['verified', 'filed', 'corrected'] as const;

/** True when finance may deposit this line now. */
export const isRecapLinePayable = (line: TRecapLine) =>
	line.remaining > 0 && (PAYABLE_FILING_STATUSES as readonly string[]).includes(line.filingStatus);

export type TRecap = {
	lines: TRecapLine[];
	totalNetPayable: number;
	totalPaid: number;
	totalRemaining: number;
};

export function recapQueryOptions(year: number, month: number) {
	return queryOptions({
		queryKey: ['tax-recap', year, month],
		queryFn: () => getData<TRecap>(`/taxes/recap?year=${year}&month=${month}`),
	});
}

/** Builds the CSV download URL (the browser streams it with the session cookie). */
export function recapCsvUrl(year: number, month: number): string {
	return `${API_URL}/taxes/export.csv?year=${year}&month=${month}`;
}

/** Builds the XLSX download URL (phase 3). */
export function recapXlsxUrl(year: number, month: number): string {
	return `${API_URL}/taxes/export.xlsx?year=${year}&month=${month}`;
}

/* ------------------------------ records -------------------------------- */

export type TTaxRecord = {
	id: string;
	organizationId: string | null;
	code: string;
	taxTypeId: string;
	periodYear: number;
	periodMonth: number;
	taxableBase: number;
	taxAmount: number;
	filingStatus: string;
	verifiedBy: string | null;
	filedOn: string | null;
	notes: string | null;
};

export type TTaxRecordListParams = {
	page: number;
	limit: number;
	year?: number;
	month?: number;
};

export function taxRecordsQueryOptions(params: TTaxRecordListParams) {
	const search = new URLSearchParams({
		page: String(params.page),
		limit: String(params.limit),
	});
	if (params.year) search.set('year', String(params.year));
	if (params.month) search.set('month', String(params.month));
	return queryOptions({
		queryKey: ['tax-records', params],
		queryFn: () =>
			getDataPaginated<TTaxRecord>(`/taxes/records?${search.toString()}`),
	});
}

export function createTaxRecord(input: Record<string, unknown>) {
	return sendData<TTaxRecord>('/taxes/records', 'POST', input);
}

export function updateTaxRecord(id: string, input: Record<string, unknown>) {
	return sendData<TTaxRecord>(`/taxes/records/${id}`, 'PATCH', input);
}

export function transitionTaxRecord(id: string, to: string, filedOn?: string | null) {
	return sendData<TTaxRecord>(`/taxes/records/${id}/transition`, 'POST', {
		to,
		filedOn: filedOn ?? null,
	});
}

export function previewTax(input: {
	taxTypeId: string;
	taxableBase: number;
	date: string;
}) {
	return sendData<{ taxAmount: number; rate: string; effectiveFrom: string }>(
		'/taxes/records/preview',
		'POST',
		input,
	);
}

/* ----------------------------- corrections ------------------------------ */

export type TTaxCorrection = {
	id: string;
	taxRecordId: string;
	amount: number;
	reason: string;
	evidenceDocumentId: string | null;
	createdBy: string | null;
	createdAt: string;
};

export function correctionsQueryOptions(recordId: string) {
	return queryOptions({
		queryKey: ['tax-corrections', recordId],
		queryFn: () =>
			getData<TTaxCorrection[]>(`/taxes/records/${recordId}/corrections`),
	});
}

export function addCorrection(
	recordId: string,
	input: { amount: number; reason: string; evidenceDocumentId?: string | null },
) {
	return sendData<TTaxCorrection>(
		`/taxes/records/${recordId}/corrections`,
		'POST',
		input,
	);
}

/* ----------------------------- withholding ----------------------------- */

export type TWithholdingRecord = {
	id: string;
	organizationId: string | null;
	code: string;
	taxTypeId: string;
	counterpartyType: string | null;
	counterpartyId: string | null;
	baseAmount: number;
	taxAmount: number;
	transactionDate: string | null;
	periodYear: number | null;
	periodMonth: number | null;
	status: string;
	taxObjectCode: string | null;
	withholdingSlipNumber: string | null;
	counterpartyTaxId: string | null;
	sourceModule: string | null;
	coretaxStatus: TCoretaxStatus;
	/** Coretax reference document (M10-9); null exports as PaymentProof with the code. */
	referenceDocumentType: TReferenceDocumentType | null;
	referenceDocumentNumber: string | null;
	referenceDocumentDate: string | null;
	/** ERP-0258: who withheld; `withheld_from_us` is a customer's bukti potong (our PPh 23 credit). */
	direction: TWithholdingDirection;
	/** ERP-0258: the customer name of a customer's bukti potong, else the free-text counterparty. */
	counterpartyName: string | null;
};

/** Who withheld (ERP-0258, M09-17/M10-13). */
export const WITHHOLDING_DIRECTIONS = ['withheld_by_us', 'withheld_from_us'] as const;
export type TWithholdingDirection = (typeof WITHHOLDING_DIRECTIONS)[number];

/** Reference document kinds of a bukti potong, the DJP BPPU codes (M10-9). */
export const REFERENCE_DOCUMENT_TYPES = ['CommercialInvoice', 'PaymentProof', 'Contract', 'TaxInvoice', 'Other'] as const;
export type TReferenceDocumentType = (typeof REFERENCE_DOCUMENT_TYPES)[number];

export const CORETAX_STATUSES = ['not_exported', 'exported', 'uploaded'] as const;
export type TCoretaxStatus = (typeof CORETAX_STATUSES)[number];

/** Bukti-potong data and Coretax status (ERP-0140). */
export function updateWithholdingCoretax(
	id: string,
	input: { coretaxStatus?: TCoretaxStatus; withholdingSlipNumber?: string | null; counterpartyTaxId?: string | null; taxObjectCode?: string | null },
) {
	return sendData<TWithholdingRecord>(`/taxes/withholdings/${id}/coretax`, 'PATCH', input);
}

export function withholdingQueryOptions(params: { page: number; limit: number; direction?: TWithholdingDirection }) {
	const search = new URLSearchParams({
		page: String(params.page),
		limit: String(params.limit),
	});
	if (params.direction) search.set('direction', params.direction);
	return queryOptions({
		queryKey: ['tax-withholding', params],
		queryFn: () =>
			getDataPaginated<TWithholdingRecord>(`/taxes/withholdings?${search.toString()}`),
	});
}

export function createWithholding(input: Record<string, unknown>) {
	return sendData<TWithholdingRecord>('/taxes/withholdings', 'POST', input);
}

export function updateWithholding(id: string, input: Record<string, unknown>) {
	return sendData<TWithholdingRecord>(`/taxes/withholdings/${id}`, 'PATCH', input);
}

export function transitionWithholding(id: string, to: string) {
	return sendData<TWithholdingRecord>(
		`/taxes/withholdings/${id}/transition`,
		'POST',
		{ to },
	);
}

/* ----------------------------- PPh 21 tables (ERP-0138) ----------------------------- */

export type TPph21Tables = {
	ptkp: { statusCode: string; annualAmount: number; terCategory: string }[];
	ptkpEffectiveFrom: string | null;
	ter: { category: string; lowerBound: number; rate: string }[];
	terEffectiveFrom: string | null;
	brackets: { lowerBound: number; rate: string }[];
	bracketsEffectiveFrom: string | null;
	terVersions: { effectiveFrom: string; rows: number }[];
};

export type TTerImportResult = {
	imported: number;
	effectiveFrom: string[];
	errors: { row: number; code: string; value: string }[];
};

export function pph21TablesQueryOptions(date?: string) {
	return queryOptions({
		queryKey: ['tax', 'pph21', date ?? 'today'],
		queryFn: () => getData<TPph21Tables>(`/taxes/pph21/tables${date ? `?date=${date}` : ''}`),
	});
}

/** Uploads the official TER table (CSV); all rows or none. */
export async function importTerRates(file: File): Promise<TTerImportResult> {
	const form = new FormData();
	form.append('file', file);
	const response = await fetchOrNetworkError(`${API_URL}/taxes/pph21/ter-rates/import`, {
		method: 'POST',
		credentials: 'include',
		headers: { ...organizationHeaders() },
		body: form,
	});
	const envelope = (await response.json()) as TApiResponse<TTerImportResult>;
	if (!response.ok) throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? 'Request failed');
	return envelope.data as TTerImportResult;
}
