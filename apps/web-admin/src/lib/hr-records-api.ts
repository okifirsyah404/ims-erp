import type { TApiPaginatedResponse, TApiResponse } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { fetchOrNetworkError } from '@/lib/network-error';

/**
 * API client for the M08 employee records (`/human-resources/*`): attendance, leave,
 * overtime, tasks, schedules, monthly salary summaries, salary periods, plus the
 * employee payee accounts that finance owns (`/finance/employee-bank-accounts`).
 * Employees themselves are ERP-0034 (`@/lib/hr-api`). Money is IDR minor
 * units; business dates `YYYY-MM-DD`; times `HH:MM`.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const ATTENDANCE_STATUSES = ['present', 'permit', 'sick', 'leave', 'absent', 'holiday'] as const;
export type TAttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
/** U-17 (RU-12): statuses HR may enter by hand; leave only comes from the Leave menu. */
export const MANUAL_ATTENDANCE_STATUSES = ATTENDANCE_STATUSES.filter((status) => status !== 'leave');
export const REQUEST_STATUSES = ['submitted', 'approved', 'rejected', 'cancelled'] as const;
export type TRequestStatus = (typeof REQUEST_STATUSES)[number];
export const TASK_STATUSES = ['open', 'done', 'cancelled'] as const;
export type TTaskStatus = (typeof TASK_STATUSES)[number];

export const REQUEST_STATUS_VARIANT: Record<TRequestStatus, 'default' | 'secondary' | 'outline' | 'destructive'> = {
	submitted: 'secondary',
	approved: 'default',
	rejected: 'destructive',
	cancelled: 'outline',
};

export type TPersonRef = { id: string; employeeCode: string; fullName: string };


export type TAttendanceRecord = {
	status: TAttendanceStatus;
	checkIn: string | null;
	checkOut: string | null;
	notes: string | null;
	source: 'manual' | 'import' | 'leave';
	leaveRequestId: string | null;
};
export type TAttendanceDayRow = { employee: TPersonRef; record: TAttendanceRecord | null; siteCheckIn?: boolean };
/** One row of the attendance list view (across dates). */
export type TAttendanceListRow = TAttendanceRecord & { id: string; employeeId: string; attendanceDate: string; employee: TPersonRef | null };
export type TAttendanceRecordInput = TAttendanceEntry & { date: string };
export type TAttendanceMonthRow = { employee: TPersonRef; counts: Record<TAttendanceStatus, number> };
export type TAttendanceEntry = { employeeId: string; status: TAttendanceStatus; checkIn: string | null; checkOut: string | null; notes: string | null };

export type TRowError = { row: number; code: string; value: string };
export type TImportResult = { imported: number; errors: TRowError[] };

export type TLeaveType = {
	id: string;
	code: string;
	name: string;
	usesQuota: boolean;
	annualQuotaDays: number;
	/** The attendance written for an approved leave; `sick` needs the doctor's letter (U-20, RU-14). */
	attendanceStatus?: 'leave' | 'sick' | 'permit';
	isActive?: boolean;
};
/** U-20: one file attached to a leave request. */
export type TLeaveAttachment = { documentId: string; fileId: string; fileName: string };
export type TLeaveRequest = {
	id: string;
	employeeId: string;
	employee: TPersonRef | null;
	leaveType: { id: string; code: string; name: string } | null;
	/** U-20: files attached through the document module. */
	attachments?: TLeaveAttachment[];
	startDate: string;
	endDate: string;
	days: number;
	reason: string | null;
	status: TRequestStatus;
	recordedBy: string;
	decidedBy: string | null;
	decisionNote: string | null;
};
export type TLeaveBalance = {
	leaveType: { id: string; code: string; name: string; annualQuotaDays: number };
	year: number;
	approved: number;
	pending: number;
	remaining: number;
};
export type TOvertime = {
	id: string;
	employeeId: string;
	employee: TPersonRef | null;
	workDate: string;
	/** U-21: start and end `HH:MM`; null on hours-only requests. */
	startTime?: string | null;
	endTime?: string | null;
	hours: string;
	reason: string | null;
	status: TRequestStatus;
	recordedBy: string;
	decisionNote: string | null;
};

export type TTask = {
	id: string;
	employeeId: string;
	employee: TPersonRef | null;
	title: string;
	description: string | null;
	dueDate: string | null;
	status: TTaskStatus;
	doneAt: string | null;
};

/** U-23 (RU-18): itemised allowances and other deductions. */
export const SALARY_ALLOWANCE_CATEGORIES = ['transport', 'meal', 'position', 'other'] as const;
export const SALARY_DEDUCTION_CATEGORIES = ['cash_advance', 'fine', 'loan', 'uniform_tools', 'other'] as const;
export type TSalaryItemKind = 'allowance' | 'deduction';
export type TSalaryItem = { id?: string; kind: TSalaryItemKind; category: string; description: string | null; amount: number };

export type TSalaryRow = {
	id: string;
	/** U-23: the item lines (printed on the payslip). */
	items?: TSalaryItem[];
	period: string;
	employeeId: string;
	employeeName: string;
	baseSalary: number;
	allowances: number;
	overtimePay: number;
	bonus: number;
	deductions: number;
	/** ERP-0138: PPh 21 (negative on an annual refund) and BPJS. */
	pph21Amount: number;
	bpjsEmployeeAmount: number;
	bpjsCompanyAmount: number;
	taxableGross: number;
	ptkpStatus: string | null;
	terRate: string | null;
	taxMethod: 'ter' | 'annual' | null;
	journalEntryId: string | null;
	netPay: number;
	notes: string | null;
	status: 'draft' | 'approved';
	overtimeHours: number;
	/** B-39 (PG-3): attendance deductions, each part of `deductions`. */
	absenceDeduction: number;
	unpaidLeaveDeduction: number;
	lateDeduction: number;
	prorateDeduction: number;
	/** B-39 (PG-2, PG-6): the counts behind them; 0 until attendance was applied. */
	workingDays: number;
	absentDays: number;
	unpaidLeaveDays: number;
	lateCount: number;
	fieldDays: number;
};
export type TSalaryPeriod = {
	period: string;
	rows: TSalaryRow[];
	totals: Pick<
		TSalaryRow,
		'baseSalary' | 'allowances' | 'overtimePay' | 'bonus' | 'deductions' | 'pph21Amount' | 'bpjsEmployeeAmount' | 'bpjsCompanyAmount' | 'netPay'
	>;
	state: 'empty' | 'draft' | 'approved';
};
/** `deductions` = the other deductions; the server adds the four attendance deductions (B-39) and the lines (U-23). */
export type TSalaryInput = { items?: TSalaryItem[] } & Pick<
	TSalaryRow,
	| 'period'
	| 'employeeId'
	| 'baseSalary'
	| 'allowances'
	| 'overtimePay'
	| 'bonus'
	| 'deductions'
	| 'notes'
	| 'absenceDeduction'
	| 'unpaidLeaveDeduction'
	| 'lateDeduction'
	| 'prorateDeduction'
>;

/** B-39: the sum of the four attendance deductions of a row. */
export const attendanceDeductions = (row: Pick<TSalaryRow, 'absenceDeduction' | 'unpaidLeaveDeduction' | 'lateDeduction' | 'prorateDeduction'>) =>
	row.absenceDeduction + row.unpaidLeaveDeduction + row.lateDeduction + row.prorateDeduction;

async function request<T>(path: string, init?: RequestInit): Promise<TApiResponse<T>> {
	const isForm = init?.body instanceof FormData;
	const response = await fetchOrNetworkError(`${API_URL}${path}`, {
		credentials: 'include',
		headers: {
			'Accept-Language': currentLanguage(),
			...(init?.body != null && !isForm ? { 'Content-Type': 'application/json' } : {}),
		},
		...init,
	});
	const envelope = (await response.json()) as TApiResponse<T>;
	if (!response.ok) throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? 'Request failed');
	return envelope;
}

const send = async <T>(path: string, method: string, body?: unknown): Promise<T> =>
	(await request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })).data as T;

const upload = async (path: string, file: File): Promise<TImportResult> => {
	const form = new FormData();
	form.append('file', file);
	return (await request<TImportResult>(path, { method: 'POST', body: form })).data as TImportResult;
};

const query = (params: Record<string, unknown>) => {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key, String(value));
	return search.size ? `?${search}` : '';
};

const paginated = <T>(key: readonly unknown[], path: string) =>
	queryOptions({
		queryKey: key,
		queryFn: async () => {
			const envelope = (await request<T[]>(path)) as TApiPaginatedResponse<T>;
			return { meta: envelope.pagination, data: envelope.data };
		},
	});

const single = <T>(key: readonly unknown[], path: string, enabled = true) =>
	queryOptions({ queryKey: key, queryFn: async () => (await request<T>(path)).data as T, enabled, retry: false });

/** Downloads a template with the session cookie and saves it. */
export async function downloadTemplate(path: string, filename: string): Promise<void> {
	const response = await fetchOrNetworkError(`${API_URL}${path}`, { credentials: 'include', headers: { 'Accept-Language': currentLanguage() } });
	if (!response.ok) throw new Error('Download failed');
	const url = URL.createObjectURL(await response.blob());
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	link.click();
	URL.revokeObjectURL(url);
}

// Employees (M08 additions to ERP-0034)
export const activeEmployeesQueryOptions = () => single<TPersonRef[]>(['hr', 'employees', 'active'], '/human-resources/active-employees');

// Attendance
export const attendanceDayQueryOptions = (date: string) => single<TAttendanceDayRow[]>(['hr', 'attendance', 'day', date], `/human-resources/attendances/day?date=${date}`);
export const attendanceMonthQueryOptions = (period: string) =>
	single<TAttendanceMonthRow[]>(['hr', 'attendance', 'month', period], `/human-resources/attendances/month?period=${period}`);
export const saveAttendanceDay = (date: string, entries: TAttendanceEntry[]) =>
	send<{ saved: number; skipped: number }>('/human-resources/attendances/day', 'PUT', { date, entries });
export const importAttendance = (file: File) => upload('/human-resources/attendances/import', file);
export const attendanceListQueryOptions = (params: {
	page?: number;
	employeeId?: string;
	from?: string;
	to?: string;
	status?: TAttendanceStatus;
	sort?: 'attendanceDate' | 'status' | 'checkInAt' | 'createdAt';
	order?: 'asc' | 'desc';
}) =>
	paginated<TAttendanceListRow>(['hr', 'attendance', 'list', params], `/human-resources/attendances${query(params)}`);
export const createAttendance = (input: TAttendanceRecordInput) => send<TAttendanceListRow>('/human-resources/attendances', 'POST', input);
export const updateAttendance = (id: string, input: TAttendanceRecordInput) =>
	send<TAttendanceListRow>(`/human-resources/attendances/${id}`, 'PUT', input);
export const removeAttendance = (id: string) => send<{ removed: true }>(`/human-resources/attendances/${id}`, 'DELETE');

// Leave and overtime
export const leaveTypesQueryOptions = () => single<TLeaveType[]>(['hr', 'leave-types'], '/human-resources/leave-types');
export const leaveRequestsQueryOptions = (params: {
	page?: number;
	status?: TRequestStatus;
	period?: string;
	employeeId?: string;
	sort?: 'startDate' | 'endDate' | 'days' | 'status' | 'createdAt';
	order?: 'asc' | 'desc';
}) =>
	paginated<TLeaveRequest>(['hr', 'leave', params], `/human-resources/leave${query(params)}`);
export const leaveBalancesQueryOptions = (employeeId: string, year: number) =>
	single<TLeaveBalance[]>(['hr', 'leave', 'balances', employeeId, year], `/human-resources/leave/balances?employeeId=${employeeId}&year=${year}`, !!employeeId);
type TLeaveInput = { employeeId: string; leaveTypeId: string; startDate: string; endDate: string; reason: string | null };

/** The leave form as `multipart/form-data` when it carries the attachment (U-20, RU-14). */
function leaveBody(input: TLeaveInput, file?: File | null): FormData | TLeaveInput {
	if (!file) return input;
	const form = new FormData();
	for (const [key, value] of Object.entries(input)) form.append(key, value ?? '');
	form.append('file', file);
	return form;
}
const sendLeave = async (path: string, method: string, body: FormData | TLeaveInput) =>
	(await request<TLeaveRequest>(path, { method, body: body instanceof FormData ? body : JSON.stringify(body) })).data as TLeaveRequest;
export const createLeave = (input: TLeaveInput, file?: File | null) => sendLeave('/human-resources/leave', 'POST', leaveBody(input, file));
export const updateLeave = (id: string, input: TLeaveInput, file?: File | null) => sendLeave(`/human-resources/leave/${id}`, 'PUT', leaveBody(input, file));
/** U-20: a short-lived link of one attachment; opening it is logged in the document access trail. */
export const leaveAttachmentLink = (id: string, fileId: string) =>
	request<{ url: string; fileName: string; mimeType: string | null }>(`/human-resources/leave/${id}/attachments/${fileId}`).then((envelope) => envelope.data!);
export const decideLeave = (id: string, action: 'approve' | 'reject' | 'cancel', note: string | null) =>
	send<TLeaveRequest>(`/human-resources/leave/${id}/${action}`, 'POST', { note });
export const overtimeQueryOptions = (params: {
	page?: number;
	status?: TRequestStatus;
	period?: string;
	employeeId?: string;
	sort?: 'workDate' | 'hours' | 'status' | 'createdAt';
	order?: 'asc' | 'desc';
}) =>
	paginated<TOvertime>(['hr', 'overtime', params], `/human-resources/overtime${query(params)}`);
/** U-21 (RU-15): an overtime is recorded by its start and end; the server computes the hours. */
type TOvertimeInput = { employeeId: string; workDate: string; startTime: string; endTime: string; reason: string | null };
export const createOvertime = (input: TOvertimeInput) => send<TOvertime>('/human-resources/overtime', 'POST', input);
export const updateOvertime = (id: string, input: TOvertimeInput) => send<TOvertime>(`/human-resources/overtime/${id}`, 'PUT', input);
/** U-21: the estimated pay with the payroll's rule (`rule` names which applied; `off` = not computed). */
export type TOvertimeEstimate = { paidHours: number; pay: number; rule: 'employee' | 'company' | 'formula' | 'off'; baseSalary: number; employeeRate: number | null };
export const overtimeEstimateQueryOptions = (params: { employeeId: string; workDate: string; hours: number }) =>
	single<TOvertimeEstimate>(['hr', 'overtime', 'estimate', params], `/human-resources/overtime/estimate${query(params)}`);
export const decideOvertime = (id: string, action: 'approve' | 'reject' | 'cancel', note: string | null) =>
	send<TOvertime>(`/human-resources/overtime/${id}/${action}`, 'POST', { note });

// Tasks
export const tasksQueryOptions = (params: {
	page?: number;
	/** Rows per page, at most 200 (the employee detail section, U-15). */
	limit?: number;
	status?: TTaskStatus;
	employeeId?: string;
	sort?: 'title' | 'status' | 'dueDate' | 'createdAt';
	order?: 'asc' | 'desc';
}) =>
	paginated<TTask>(['hr', 'tasks', params], `/human-resources/employee-tasks${query(params)}`);
export const createTask = (input: { employeeId: string; title: string; description: string | null; dueDate: string | null }) =>
	send<TTask>('/human-resources/employee-tasks', 'POST', input);
export const updateTask = (id: string, input: { employeeId: string; title: string; description: string | null; dueDate: string | null }) =>
	send<TTask>(`/human-resources/employee-tasks/${id}`, 'PUT', input);
export const removeTask = (id: string) => send<{ removed: true }>(`/human-resources/employee-tasks/${id}`, 'DELETE');
export const setTaskStatus = (id: string, status: TTaskStatus) => send<TTask>(`/human-resources/employee-tasks/${id}/status`, 'POST', { status });

// Work schedule (ERP-0118)
/** One shift; a day off has no times, an end before the start is an overnight shift. */
export type TShift = { isDayOff: boolean; shiftStart: string | null; shiftEnd: string | null; shiftLabel: string | null };
export type TScheduleCell = TShift & { id: string; employeeId: string; workDate: string };
export type TScheduleWeek = {
	start: string;
	dates: string[];
	rows: { employee: TPersonRef; cells: Record<string, TScheduleCell | null> }[];
};
export type TScheduleInput = TShift & { employeeId: string; workDate: string };
export const scheduleWeekQueryOptions = (start: string) =>
	single<TScheduleWeek>(['hr', 'schedule', 'week', start], `/human-resources/schedules/week?start=${start}`);
export const createSchedule = (input: TScheduleInput) => send<TScheduleCell>('/human-resources/schedules', 'POST', input);
export const updateSchedule = (id: string, input: TScheduleInput) => send<TScheduleCell>(`/human-resources/schedules/${id}`, 'PUT', input);
export const removeSchedule = (id: string) => send<{ removed: true }>(`/human-resources/schedules/${id}`, 'DELETE');
/** Fills `from`..`to` from a Monday-first weekly pattern; taken cells are skipped. */
export const fillSchedule = (input: { from: string; to: string; employeeIds?: string[]; pattern: TShift[] }) =>
	send<{ created: number; skipped: number }>('/human-resources/schedules/fill', 'POST', input);

// Salary periods (ERP-0119): money in IDR minor units
export type TSalaryPeriodRow = {
	id: string;
	employeeId: string;
	baseSalary: number;
	fixedAllowances: number;
	/** U-21 (RU-16): the employee's own overtime rate per hour; null = company rate or formula. */
	overtimeHourlyRate?: number | null;
	currencyCode: string;
	effectiveFrom: string;
	effectiveTo: string | null;
	isActive: boolean;
};
export const salaryPeriodsQueryOptions = (employeeId: string) =>
	single<TSalaryPeriodRow[]>(['hr', 'salary-periods', employeeId], `/human-resources/employees/${employeeId}/salaries`);
export const createSalaryPeriod = (employeeId: string, input: { effectiveFrom: string; baseSalary: number; fixedAllowances: number; overtimeHourlyRate: number | null }) =>
	send<TSalaryPeriodRow>(`/human-resources/employees/${employeeId}/salaries`, 'POST', input);
export const updateSalaryPeriod = (id: string, input: { baseSalary: number; fixedAllowances: number; overtimeHourlyRate: number | null }) =>
	send<TSalaryPeriodRow>(`/human-resources/salaries/${id}`, 'PUT', input);
export const removeSalaryPeriod = (id: string) => send<{ removed: true }>(`/human-resources/salaries/${id}`, 'DELETE');

// Employee payee accounts (ERP-0119): owned by finance; the number is masked without `employee:read_private`
export const EMPLOYEE_ACCOUNT_TYPES = ['bank', 'ewallet'] as const;
export type TEmployeeBankAccount = {
	id: string;
	code: string;
	employeeId: string;
	accountType: (typeof EMPLOYEE_ACCOUNT_TYPES)[number];
	bankName: string | null;
	bankCode: string | null;
	accountNumber: string | null;
	accountHolder: string | null;
	isPrimary: boolean;
	isActive: boolean;
	masked: boolean;
};
export type TEmployeeBankAccountInput = {
	accountType: (typeof EMPLOYEE_ACCOUNT_TYPES)[number];
	bankName: string;
	bankCode: string | null;
	accountNumber: string;
	accountHolder: string;
	isPrimary: boolean;
	isActive: boolean;
};
export const employeeBankAccountsQueryOptions = (employeeId: string) =>
	single<TEmployeeBankAccount[]>(['hr', 'bank-accounts', employeeId], `/finance/employee-bank-accounts?employeeId=${employeeId}`);
export const createEmployeeBankAccount = (employeeId: string, input: TEmployeeBankAccountInput) =>
	send<TEmployeeBankAccount>('/finance/employee-bank-accounts', 'POST', { ...input, employeeId });
export const updateEmployeeBankAccount = (id: string, input: TEmployeeBankAccountInput) =>
	send<TEmployeeBankAccount>(`/finance/employee-bank-accounts/${id}`, 'PUT', input);
export const removeEmployeeBankAccount = (id: string) => send<{ removed: true }>(`/finance/employee-bank-accounts/${id}`, 'DELETE');

// Payroll settings (ERP-0120): application admins only
export type TPayrollSettings = { payDay: number | null; nextRunDate: string | null };
export const payrollSettingsQueryOptions = () => single<TPayrollSettings>(['hr', 'payroll-settings'], '/human-resources/payroll-settings');
export const savePayrollSettings = (input: { payDay: number | null }) =>
	send<TPayrollSettings>('/human-resources/payroll-settings', 'PUT', input);

// Statutory payroll settings (ERP-0138): PPh 21 and BPJS toggles, application admins only
export type TPayrollStatutory = {
	pph21Enabled: boolean;
	bpjsHealthEnabled: boolean;
	bpjsEmploymentEnabled: boolean;
	jkkRate: string;
	healthWageCap: number;
	pensionWageCap: number | null;
};
export const payrollStatutoryQueryOptions = () =>
	single<TPayrollStatutory>(['hr', 'payroll-statutory'], '/human-resources/payroll-settings/statutory');
export const savePayrollStatutory = (input: TPayrollStatutory) =>
	send<TPayrollStatutory>('/human-resources/payroll-settings/statutory', 'PUT', input);

// Attendance deductions and overtime pay (B-39): application admins only
export type TPayrollDeductions = {
	absenceEnabled: boolean;
	unpaidLeaveEnabled: boolean;
	lateEnabled: boolean;
	prorateEnabled: boolean;
	lateToleranceMinutes: number;
	/** Minor units per late arrival. */
	lateDeductionAmount: number;
	overtimePayEnabled: boolean;
	/** Minor units per hour; `null` = statutory (1/173 of the base salary, 1.5x / 2x). */
	overtimeHourlyRate: number | null;
	unpaidLeaveTypeIds: string[];
};
export const payrollDeductionsQueryOptions = () =>
	single<TPayrollDeductions>(['hr', 'payroll-deductions'], '/human-resources/payroll-settings/deductions');
export const savePayrollDeductions = (input: TPayrollDeductions) =>
	send<TPayrollDeductions>('/human-resources/payroll-settings/deductions', 'PUT', input);

// Employee documents (ERP-0121): registry rows of the document module kept on the employee
export const EMPLOYEE_DOCUMENT_TYPES = ['employment_agreement', 'id_card', 'tax_id', 'cv', 'certificate', 'other'] as const;
export type TEmployeeDocumentType = (typeof EMPLOYEE_DOCUMENT_TYPES)[number];
export type TEmployeeDocumentFile = { id: string; fileName: string; mimeType: string | null; sizeBytes: number | null; uploadedAt: string };
export type TEmployeeDocument = {
	id: string;
	code: string;
	documentType: string;
	title: string;
	status: 'draft' | 'submitted' | 'approved' | 'issued' | 'void' | 'expired' | 'archived';
	createdAt: string;
	files: TEmployeeDocumentFile[];
};
export const employeeDocumentsQueryOptions = (employeeId: string) =>
	single<TEmployeeDocument[]>(['hr', 'employee-documents', employeeId], `/human-resources/employees/${employeeId}/documents`);
export const createEmployeeDocument = (employeeId: string, input: { documentType: TEmployeeDocumentType; title: string | null }) =>
	send<TEmployeeDocument>(`/human-resources/employees/${employeeId}/documents`, 'POST', input);
export const uploadEmployeeDocumentFile = async (employeeId: string, documentId: string, file: File) => {
	const form = new FormData();
	form.append('file', file);
	return (await request<TEmployeeDocumentFile>(`/human-resources/employees/${employeeId}/documents/${documentId}/files`, { method: 'POST', body: form })).data;
};
export const employeeDocumentDownloadUrl = (employeeId: string, documentId: string, fileId: string) =>
	send<{ url: string; fileName: string }>(`/human-resources/employees/${employeeId}/documents/${documentId}/files/${fileId}/download`, 'GET');
export const voidEmployeeDocument = (employeeId: string, documentId: string) =>
	send<TEmployeeDocument>(`/human-resources/employees/${employeeId}/documents/${documentId}/void`, 'POST');
export const regenerateAgreementPdf = (employeeId: string, documentId: string) =>
	send<{ queued: true }>(`/human-resources/employees/${employeeId}/documents/${documentId}/regenerate-pdf`, 'POST');

/** The employment agreement print view data (public, render token). */
export type TAgreementRender = {
	document: { id: string; code: string; title: string; status: string };
	employee: {
		employeeCode: string;
		fullName: string;
		nationalId: string | null;
		email: string | null;
		phone: string | null;
		employmentType: string;
		workType: string;
		hireDate: string | null;
		gender: string | null;
		birthPlace: string | null;
		birthDate: string | null;
		maritalStatus: string | null;
	};
	address: {
		addressLine: string;
		postalCode: string | null;
		villageName: string | null;
		districtName: string | null;
		regencyName: string | null;
		provinceName: string | null;
	} | null;
	profile: import('./company-api').TCompanyProfile | null;
};
export const agreementRenderQueryOptions = (documentId: string, token: string) =>
	queryOptions({
		queryKey: ['hr', 'agreement-render', documentId],
		queryFn: async () => (await request<TAgreementRender>(`/human-resources/public/v1/render/employment-agreements/${documentId}?token=${encodeURIComponent(token)}`)).data as TAgreementRender,
		retry: false,
	});

// Payslips (ERP-0122)
export const payslipDownloadUrl = (recordId: string) =>
	send<{ url: string; fileName: string }>(`/human-resources/salary-records/${recordId}/payslip`, 'GET');
export const regeneratePayslip = (recordId: string) => send<{ queued: true }>(`/human-resources/salary-records/${recordId}/payslip/regenerate`, 'POST');
/** Saves every ready payslip of a period as one ZIP (session cookie). */
export const downloadPayslipZip = (period: string) => downloadTemplate(`/human-resources/salary-records/payslips.zip?period=${period}`, `slip-gaji-${period}.zip`);
export type TMyPayslip = { recordId: string; period: string; netPay: number; ready: boolean };
export const myPayslipsQueryOptions = () => single<TMyPayslip[]>(['me', 'payslips'], '/users/me/payslips');
export const myPayslipDownloadUrl = (recordId: string) => send<{ url: string; fileName: string }>(`/users/me/payslips/${recordId}/download`, 'GET');

/** The payslip print view data (public, render token). */
export type TPayslipRender = {
	document: { id: string; code: string; title: string };
	/** U-23 (RU-18): the item lines, printed one by one. */
	items?: TSalaryItem[];
	record: {
		period: string;
		baseSalary: number;
		allowances: number;
		overtimePay: number;
		bonus: number;
		deductions: number;
		/** B-39: attendance deductions and their counts. */
		absenceDeduction: number;
		unpaidLeaveDeduction: number;
		lateDeduction: number;
		prorateDeduction: number;
		absentDays: number;
		unpaidLeaveDays: number;
		lateCount: number;
		overtimeHours: number;
		netPay: number;
		notes: string | null;
		approvedAt: string | null;
		approvedByName: string | null;
	};
	employee: { employeeCode: string; fullName: string; employmentType: string };
	payee: { bankName: string | null; accountNumber: string | null; accountHolder: string | null } | null;
	profile: import('./company-api').TCompanyProfile | null;
};
export const payslipRenderQueryOptions = (documentId: string, token: string) =>
	queryOptions({
		queryKey: ['hr', 'payslip-render', documentId],
		queryFn: async () => (await request<TPayslipRender>(`/human-resources/public/v1/render/payslips/${documentId}?token=${encodeURIComponent(token)}`)).data as TPayslipRender,
		retry: false,
	});

// Salary summaries
/** B-45 (KL-4): one freelance employee's valid working days in a period. */
export type TFreelancePayRow = {
	employeeId: string;
	employeeCode: string;
	name: string;
	employmentStatus: string;
	rateType: 'daily' | 'lump_sum' | null;
	dailyRate: number | null;
	checkInDays: number;
	validDays: number;
	amount: number | null;
	/** M09-18: valid days a live wage already paid, and what is left. */
	paidDays: number;
	unpaidDays: number;
	unpaidAmount: number | null;
	days: { date: string; projects: string[]; projectIds: string[]; reported: boolean; paid: boolean }[];
	wages: TFreelanceWageBrief[];
};
export type TFreelancePaySummary = {
	from: string;
	to: string;
	reportsRequired: boolean;
	rows: TFreelancePayRow[];
	totalAmount: number;
	totalUnpaid: number;
};
export const freelancePayQueryOptions = (from: string, to: string) =>
	single<TFreelancePaySummary>(['hr', 'freelance-pay', from, to], `/human-resources/freelance-pay?from=${from}&to=${to}`);

/* ----------------------------- M09-18 freelance wages ----------------------------- */

export const FREELANCE_WAGE_STATUSES = ['recorded', 'paid', 'void'] as const;
export type TFreelanceWageStatus = (typeof FREELANCE_WAGE_STATUSES)[number];
export const FREELANCE_WAGE_STATUS_VARIANT: Record<TFreelanceWageStatus, 'default' | 'secondary' | 'outline' | 'destructive'> = {
	recorded: 'secondary',
	paid: 'default',
	void: 'outline',
};
/** A wage of the recap period (M09-18). */
export type TFreelanceWageBrief = {
	id: string;
	rateType: 'daily' | 'lump_sum';
	status: TFreelanceWageStatus;
	amount: number;
	validDays: number;
	periodFrom: string | null;
	periodTo: string | null;
	projectId: string | null;
	description: string | null;
	paymentId: string | null;
	paidAt: string | null;
	voidReason: string | null;
};
export type TFreelanceWagePaymentFields = {
	cashBankAccountId: string;
	paymentDate: string;
	paymentMethod: 'bank_transfer' | 'cash' | 'e_wallet';
	notes: string | null;
};
export type TFreelanceWagePayInput =
	| ({ rateType: 'daily'; employeeId: string; from: string; to: string } & TFreelanceWagePaymentFields)
	| ({ rateType: 'lump_sum'; employeeId: string; projectId: string; amount: number; description: string } & TFreelanceWagePaymentFields);
/** Records the wage, posts the project cost and executes the payment in one step. */
export const payFreelanceWage = (input: TFreelanceWagePayInput) => send<TFreelanceWageBrief>('/human-resources/freelance-pay/wages', 'POST', input);
/** Voids a paid wage: cash, accrual and project costs are reversed. */
export const voidFreelanceWage = (id: string, reason: string) =>
	send<TFreelanceWageBrief>(`/human-resources/freelance-pay/wages/${id}/void`, 'POST', { reason });

export const salaryQueryOptions = (period: string) => single<TSalaryPeriod>(['hr', 'salary', period], `/human-resources/salary-records?period=${period}`);
export const saveSalary = (input: TSalaryInput) => send<TSalaryRow>('/human-resources/salary-records', 'PUT', input);
export const removeSalary = (id: string) => send<{ removed: true }>(`/human-resources/salary-records/${id}`, 'DELETE');
export const generateSalary = (period: string) => send<TSalaryPeriod>(`/human-resources/salary-records/generate?period=${period}`, 'POST');
export const approveSalary = (period: string) => send<TSalaryPeriod>(`/human-resources/salary-records/approve?period=${period}`, 'POST');
/** ERP-0138: recompute PPh 21 and BPJS on the month's drafts. */
export const recalculateSalary = (period: string) =>
	send<TSalaryPeriod>(`/human-resources/salary-records/recalculate?period=${period}`, 'POST');
/** B-39: recomputes the drafts' attendance deductions and overtime pay from attendance. */
export const applySalaryAttendance = (period: string) =>
	send<TSalaryPeriod>(`/human-resources/salary-records/attendance?period=${period}`, 'POST');
export const importSalary = (period: string, file: File) => upload(`/human-resources/salary-records/import?period=${period}`, file);

/* ----------------------------- B-44 daily work reports ----------------------------- */

export type TWorkReportRecapRow = {
	employeeId: string;
	employeeCode: string;
	fullName: string;
	placement: string;
	employmentType: string;
	filed: number;
	late: number;
	missingDates: string[];
	/** U-22: working days of the period so far, leave left out. */
	workingDays: number;
	/** U-22: average of the latest review scores; null when never scored. */
	lastScore: number | null;
};
export type TWorkReportDayRow = {
	date: string;
	status: 'filed' | 'catchUp' | 'missing' | 'leave';
	report: {
		id: string;
		workDone: string;
		projectId: string | null;
		hoursWorked: string;
		obstacles: string | null;
		planTomorrow: string | null;
		submittedAt: string;
		isLate: boolean;
		photos: { id: string; fileName: string; url: string }[];
	} | null;
};
export type TWorkReportPeriod = {
	employee: { id: string; employeeCode: string; fullName: string; placement: string; employmentType: string };
	periodType: 'week' | 'month';
	start: string;
	end: string;
	figures: {
		workingDays: number;
		filed: number;
		missing: number;
		late: number;
		hours: number;
		attendanceDays: number;
		leaveDays: number;
		overtimeHours: number;
		tasksDone: number;
		projectTasksDone: number;
	};
	days: TWorkReportDayRow[];
	review: {
		employeeSummary: string | null;
		employeePlan: string | null;
		scoreAttendance: number | null;
		scoreTimeliness: number | null;
		scoreQuality: number | null;
		scoreCompleteness: number | null;
		reviewerComment: string | null;
		reviewedAt: string | null;
	} | null;
};
export type TWorkReportReviewInput = {
	periodType: 'week' | 'month';
	date: string;
	scores: { attendance: number; timeliness: number; quality: number; completeness: number };
	comment: string | null;
};
export const workReportRecapQueryOptions = (from: string, to: string) =>
	single<TWorkReportRecapRow[]>(['hr', 'work-reports', from, to], `/human-resources/work-reports?from=${from}&to=${to}`);
export const workReportPeriodQueryOptions = (employeeId: string, periodType: 'week' | 'month', date: string) =>
	single<TWorkReportPeriod>(
		['hr', 'work-reports', 'employee', employeeId, periodType, date],
		`/human-resources/work-reports/employees/${employeeId}?periodType=${periodType}&date=${date}`,
	);
export const reviewWorkReport = (employeeId: string, input: TWorkReportReviewInput) =>
	send<TWorkReportPeriod>(`/human-resources/work-reports/employees/${employeeId}/review`, 'PUT', input);

/** U-16 (RU-10): deletes (or with `dryRun` counts) the schedules of several employees over a range. */
export const bulkDeleteSchedules = (input: { employeeIds: string[]; from: string; to: string; dryRun?: boolean }) =>
	send<{ removed: number; dryRun: boolean }>('/human-resources/schedules/bulk-delete', 'POST', input);
