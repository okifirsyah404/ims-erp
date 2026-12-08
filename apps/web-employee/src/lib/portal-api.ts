import type { TApiPaginatedResponse, TApiResponse } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { organizationHeaders } from '@/lib/organization-store';

/**
 * API client for the employee portal's self-service routes
 * (`/human-resources/me/*`).
 *
 * @remarks
 * Every route is scoped to the caller by the backend guard: no `employeeId` is
 * ever sent. The active organization header is pinned on each call so a user
 * with employee records in two organizations reads the right one.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const ATTENDANCE_STATUSES = ['present', 'permit', 'sick', 'leave', 'absent', 'holiday'] as const;
export type TAttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export type TAttendanceSource = 'manual' | 'import' | 'leave' | 'self';
export const REQUEST_STATUSES = ['submitted', 'approved', 'rejected', 'cancelled'] as const;
export type TRequestStatus = (typeof REQUEST_STATUSES)[number];
/** ADR-0035: one status vocabulary for every task (`open` is gone). */
export const TASK_STATUSES = ['todo', 'in_progress', 'done', 'cancelled'] as const;
export type TTaskStatus = (typeof TASK_STATUSES)[number];

export type TPortalOrganization = {
	organizationId: string;
	employeeId: string;
	employeeCode: string;
	fullName: string;
};

export type TMyContext = {
	employeeId: string;
	employeeCode: string;
	fullName: string;
	organizationId: string;
	organizations: TPortalOrganization[];
	/** PK-10 (KL-2): office or field. */
	placement: 'office' | 'field';
	/** PK-10 (KL-5): `freelance` changes the menu. */
	employmentType: string;
	/** PK-10 (KL 6.1, KL-10): active projects with an open task for the caller. */
	activeTaskProjects: Array<{ id: string; code: string; title: string }>;
};

export type TPortalAccess = { organizations: TPortalOrganization[] };

export type TMyProfile = {
	id: string;
	employeeCode: string;
	fullName: string;
	nickname: string | null;
	email: string | null;
	phone: string | null;
	employmentStatus: string;
	employmentType: string;
	workType: string;
	hireDate: string | null;
	photoUrl: string | null;
	address: { addressLine: string; villageId: string | null; postalCode: string | null } | null;
};

export type TMyAttendance = {
	id: string;
	status: TAttendanceStatus;
	checkIn: string | null;
	checkOut: string | null;
	notes: string | null;
	source: TAttendanceSource;
	leaveRequestId: string | null;
	attendanceDate: string;
};

export type TMyToday = { date: string; record: Omit<TMyAttendance, 'attendanceDate'> | null };
export type TMyAttendanceMonth = {
	employee: { id: string; employeeCode: string; fullName: string };
	counts: Record<TAttendanceStatus, number>;
};

export type TMyScheduleCell = {
	id: string;
	employeeId: string;
	workDate: string;
	shiftStart: string | null;
	shiftEnd: string | null;
	shiftLabel: string | null;
	isDayOff: boolean;
};
export type TMySchedule = {
	start: string;
	dates: string[];
	rows: { employee: { id: string; employeeCode: string; fullName: string }; cells: Record<string, TMyScheduleCell | null> }[];
};

export type TMyLeaveType = {
	id: string;
	code: string;
	name: string;
	usesQuota: boolean;
	annualQuotaDays: number;
	/** `sick` needs the doctor's letter (U-20, RU-14). */
	attendanceStatus?: 'leave' | 'sick' | 'permit';
};
export type TMyLeaveBalance = {
	leaveType: { id: string; code: string; name: string; annualQuotaDays: number };
	year: number;
	approved: number;
	pending: number;
	remaining: number;
};
export type TMyLeave = {
	id: string;
	employeeId: string;
	employee: { id: string; employeeCode: string; fullName: string } | null;
	leaveType: { id: string; code: string; name: string } | null;
	startDate: string;
	endDate: string;
	days: number;
	reason: string | null;
	status: TRequestStatus;
	decidedBy: string | null;
	decisionNote: string | null;
};
export type TMyOvertime = {
	id: string;
	employeeId: string;
	employee: { id: string; employeeCode: string; fullName: string } | null;
	workDate: string;
	hours: string;
	reason: string | null;
	status: TRequestStatus;
	decidedBy: string | null;
	decisionNote: string | null;
};
/** A task of the caller (`/tasks/me`, ADR-0035). */
export type TMyTask = {
	id: string;
	projectId: string | null;
	assigneeEmployeeId: string | null;
	title: string;
	description: string | null;
	dueDate: string | null;
	status: TTaskStatus;
	doneAt: string | null;
};

async function request<T>(path: string, init?: RequestInit): Promise<TApiResponse<T>> {
	const response = await fetch(`${API_URL}${path}`, {
		credentials: 'include',
		...init,
		headers: {
			// A multipart body sets its own boundary header.
			...(init?.body != null && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
			'Accept-Language': currentLanguage(),
			...organizationHeaders(),
			...init?.headers,
		},
	});
	const text = await response.text();
	const envelope = (text ? JSON.parse(text) : {}) as TApiResponse<T>;
	if (!response.ok) {
		throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? `Request failed (${response.status})`);
	}
	return envelope;
}

async function getData<T>(path: string): Promise<T> {
	const envelope = await request<T>(path);
	if (envelope.data === null) throw new Error(envelope.message ?? 'No data');
	return envelope.data;
}

async function getPaginated<T>(path: string): Promise<TApiPaginatedResponse<T>> {
	const response = await fetch(`${API_URL}${path}`, {
		credentials: 'include',
		headers: { 'Accept-Language': currentLanguage(), ...organizationHeaders() },
	});
	const text = await response.text();
	const envelope = (text ? JSON.parse(text) : {}) as TApiPaginatedResponse<T>;
	if (!response.ok) {
		throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? `Request failed (${response.status})`);
	}
	return envelope;
}

async function sendData<T>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
	const envelope = await request<T>(path, {
		method,
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	if (envelope.data === null) throw new Error(envelope.message ?? 'No data');
	return envelope.data;
}

const query = (params: Record<string, string | number | undefined>) => {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value !== undefined && value !== '') search.set(key, String(value));
	}
	const text = search.toString();
	return text ? `?${text}` : '';
};

/** Portal access probe: session only, no organization required. */
export const portalAccessQueryOptions = queryOptions({
	queryKey: ['employee-portal', 'access'] as const,
	queryFn: () => getData<TPortalAccess>('/human-resources/me/access'),
	staleTime: 60_000,
	retry: false,
});

export const myContextQueryOptions = queryOptions({
	queryKey: ['employee-portal', 'context'] as const,
	queryFn: () => getData<TMyContext>('/human-resources/me/context'),
	staleTime: 60_000,
});

export const myProfileQueryOptions = queryOptions({
	queryKey: ['employee-portal', 'profile'] as const,
	queryFn: () => getData<TMyProfile>('/human-resources/me/profile'),
});

export const updateMyProfile = (body: {
	nickname: string | null;
	phone: string | null;
	address: { addressLine: string; villageId: string | null; postalCode: string | null } | null;
}) => sendData<TMyProfile>('PATCH', '/human-resources/me/profile', body);

export const myTodayQueryOptions = queryOptions({
	queryKey: ['employee-portal', 'attendance', 'today'] as const,
	queryFn: () => getData<TMyToday>('/human-resources/me/attendance/today'),
});

export const myAttendanceMonthQueryOptions = (period: string) =>
	queryOptions({
		queryKey: ['employee-portal', 'attendance', 'month', period] as const,
		queryFn: () => getData<TMyAttendanceMonth>(`/human-resources/me/attendance/month${query({ period })}`),
	});

export const myAttendanceListQueryOptions = (period?: string) =>
	queryOptions({
		queryKey: ['employee-portal', 'attendance', 'list', period ?? 'all'] as const,
		queryFn: async () => (await getPaginated<TMyAttendance>(`/human-resources/me/attendance${query({ period })}`)).data,
	});

export const checkIn = () => sendData<TMyToday>('POST', '/human-resources/me/attendance/check-in');
export const checkOut = () => sendData<TMyToday>('POST', '/human-resources/me/attendance/check-out');

export const myScheduleQueryOptions = (start: string) =>
	queryOptions({
		queryKey: ['employee-portal', 'schedule', start] as const,
		queryFn: () => getData<TMySchedule>(`/human-resources/me/schedule${query({ start })}`),
	});

export const myLeaveTypesQueryOptions = queryOptions({
	queryKey: ['employee-portal', 'leave-types'] as const,
	queryFn: () => getData<TMyLeaveType[]>('/human-resources/me/leave-types'),
	staleTime: 300_000,
});

export const myLeaveBalancesQueryOptions = queryOptions({
	queryKey: ['employee-portal', 'leave-balances'] as const,
	queryFn: () => getData<TMyLeaveBalance[]>('/human-resources/me/leave-balances'),
});

/** M09-18 (KL-4): one of the caller's freelance wages and whether it is paid. */
export type TMyFreelanceWage = {
	id: string;
	rateType: 'daily' | 'lump_sum';
	status: 'recorded' | 'paid' | 'void';
	amount: number;
	validDays: number;
	dailyRate: number | null;
	periodFrom: string | null;
	periodTo: string | null;
	description: string | null;
	paidAt: string | null;
	voidReason: string | null;
	days: { workDate: string; amount: number; projectCodes: string }[];
};

export const myFreelanceWagesQueryOptions = (page = 1) =>
	queryOptions({
		queryKey: ['employee-portal', 'freelance-wages', page] as const,
		queryFn: () => getPaginated<TMyFreelanceWage>(`/human-resources/me/freelance-wages${query({ page, limit: 20 })}`),
	});

/** PH-PORTAL (RO6, KL-10): one of the caller's advances (amounts in sen). */
export type TMyAdvance = {
	id: string;
	code: string;
	projectId: string | null;
	amount: number;
	settledAmount: number;
	requestDate: string;
	purpose: string;
	status: 'draft' | 'submitted' | 'approved' | 'disbursed' | 'settled' | 'cancelled';
};

export const myAdvancesQueryOptions = (page = 1) =>
	queryOptions({
		queryKey: ['employee-portal', 'advances', page] as const,
		queryFn: () => getPaginated<TMyAdvance>(`/finance/me/advances${query({ page, limit: 20 })}`),
	});

/** Created and submitted to the owner in one step; `amount` in sen. */
export const requestAdvance = (body: { projectId: string | null; amount: number; purpose: string }) =>
	sendData<TMyAdvance>('POST', '/finance/me/advances', body);

/** Allowed while the owner has not approved it yet. */
export const cancelAdvance = (id: string) => sendData<TMyAdvance>('POST', `/finance/me/advances/${id}/cancel`);

export const myLeaveListQueryOptions = (period?: string) =>
	queryOptions({
		queryKey: ['employee-portal', 'leave', 'list', period ?? 'all'] as const,
		queryFn: async () => (await getPaginated<TMyLeave>(`/human-resources/me/leave${query({ period })}`)).data,
	});

/** Requests leave; a sick leave carries the doctor's letter as `multipart/form-data` (U-20, RU-14). */
export async function requestLeave(body: { leaveTypeId: string; startDate: string; endDate: string; reason: string | null }, file?: File | null): Promise<TMyLeave> {
	if (!file) return sendData<TMyLeave>('POST', '/human-resources/me/leave', body);
	const form = new FormData();
	for (const [key, value] of Object.entries(body)) form.append(key, value ?? '');
	form.append('file', file);
	const envelope = await request<TMyLeave>('/human-resources/me/leave', { method: 'POST', body: form });
	if (envelope.data === null) throw new Error(envelope.message ?? 'No data');
	return envelope.data;
}

export const cancelLeave = (id: string) => sendData<TMyLeave>('POST', `/human-resources/me/leave/${id}/cancel`);

export const myOvertimeListQueryOptions = (period?: string) =>
	queryOptions({
		queryKey: ['employee-portal', 'overtime', 'list', period ?? 'all'] as const,
		queryFn: async () => (await getPaginated<TMyOvertime>(`/human-resources/me/overtime${query({ period })}`)).data,
	});

export const requestOvertime = (body: { workDate: string; hours: number; reason: string | null }) =>
	sendData<TMyOvertime>('POST', '/human-resources/me/overtime', body);

export const myTasksQueryOptions = (status?: TTaskStatus) =>
	queryOptions({
		queryKey: ['employee-portal', 'tasks', status ?? 'all'] as const,
		// The screen keeps listing the tasks outside projects (project tasks are on the project page).
		queryFn: async () => (await getPaginated<TMyTask>(`/tasks/me${query({ status, hasProject: 'false' })}`)).data,
	});

export const setMyTaskStatus = (id: string, status: TTaskStatus) =>
	sendData<TMyTask>('POST', `/tasks/me/${id}/status`, { status });

/* ----------------------------- B-44 daily work reports ----------------------------- */

export type TWorkReportPhoto = { id: string; fileName: string; url: string };
export type TWorkReport = {
	id: string;
	reportDate: string;
	workDone: string;
	projectId: string | null;
	taskId: string | null;
	hoursWorked: string;
	obstacles: string | null;
	planTomorrow: string | null;
	submittedAt: string;
	isLate: boolean;
	photos: TWorkReportPhoto[];
};
export type TWorkReportDay = { date: string; status: 'filed' | 'catchUp' | 'missing' | 'leave'; report: TWorkReport | null };
export type TWorkReportPeriod = {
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
	days: TWorkReportDay[];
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
export type TWorkReportInput = {
	reportDate: string;
	workDone: string;
	projectId: string | null;
	hoursWorked: number;
	obstacles: string | null;
	planTomorrow: string | null;
};

export const myWorkReportsQueryOptions = () =>
	queryOptions({
		queryKey: ['employee-portal', 'work-reports'] as const,
		queryFn: () => getData<TWorkReportDay[]>('/human-resources/me/work-reports'),
	});
export const myWorkReportPeriodQueryOptions = (periodType: 'week' | 'month', date: string) =>
	queryOptions({
		queryKey: ['employee-portal', 'work-reports', 'period', periodType, date] as const,
		queryFn: () => getData<TWorkReportPeriod>(`/human-resources/me/work-reports/period${query({ periodType, date })}`),
	});
export const saveMyWorkReport = (body: TWorkReportInput) => sendData<TWorkReport>('PUT', '/human-resources/me/work-reports', body);
export const saveMyWorkReportSummary = (body: { periodType: 'week' | 'month'; date: string; summary: string | null; plan: string | null }) =>
	sendData<TWorkReportPeriod>('PUT', '/human-resources/me/work-reports/period/summary', body);
export const removeMyWorkReportPhoto = (reportId: string, photoId: string) =>
	sendData<TWorkReport>('DELETE', `/human-resources/me/work-reports/${reportId}/photos/${photoId}`);

/** Multipart upload of one photo; the JSON helpers cannot send a FormData body. */
export async function uploadMyWorkReportPhoto(reportId: string, file: File): Promise<TWorkReport> {
	const form = new FormData();
	form.set('file', file);
	const response = await fetch(`${API_URL}/human-resources/me/work-reports/${reportId}/photos`, {
		method: 'POST',
		credentials: 'include',
		headers: { 'Accept-Language': currentLanguage(), ...organizationHeaders() },
		body: form,
	});
	const text = await response.text();
	const envelope = (text ? JSON.parse(text) : {}) as TApiResponse<TWorkReport>;
	if (!response.ok || !envelope.data) {
		throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? `Request failed (${response.status})`);
	}
	return envelope.data;
}
