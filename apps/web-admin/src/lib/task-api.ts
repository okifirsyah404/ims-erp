import type { TApiPaginatedResponse, TApiResponse } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { fetchOrNetworkError } from '@/lib/network-error';

/**
 * API client for the task module (`/tasks`, ADR-0035, BE-7-1): employee tasks
 * outside projects (`projectId` null) and project checklist tasks, one model
 * and one status vocabulary. Used by the HR tasks page (WA-6-1), the employee
 * detail tasks section and the project detail tasks card (WA-3-1). Business
 * dates are `YYYY-MM-DD`; the field start time `HH:MM`.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const TASK_STATUSES = ['todo', 'in_progress', 'done', 'cancelled'] as const;
export type TTaskStatus = (typeof TASK_STATUSES)[number];
/** Statuses that still need work. */
export const isOpenTask = (status: TTaskStatus) => status === 'todo' || status === 'in_progress';

export type TTask = {
	id: string;
	projectId: string | null;
	assigneeEmployeeId: string | null;
	title: string;
	description: string | null;
	dueDate: string | null;
	/** Project stage; null for an employee task. */
	stage: string | null;
	position: number | null;
	fieldStartTime: string | null;
	status: TTaskStatus;
	doneBy: string | null;
	doneAt: string | null;
	createdBy: string | null;
	createdAt: string;
	updatedAt: string;
	assignee: { id: string; code: string; name: string } | null;
	project: { id: string; code: string } | null;
};

/** Sort keys the task list whitelists (BE-1-1). */
export type TTaskSort = 'title' | 'status' | 'dueDate' | 'createdAt';

export type TTaskListParams = {
	page?: number;
	/** Rows per page, at most 200. */
	limit?: number;
	projectId?: string;
	/** `false`: employee tasks only; `true`: project tasks only. */
	hasProject?: boolean;
	assigneeEmployeeId?: string;
	status?: TTaskStatus;
	due?: 'overdue' | 'today' | 'upcoming' | 'none';
	search?: string;
	sort?: TTaskSort;
	order?: 'asc' | 'desc';
};

/** `POST /tasks`: without `projectId` an employee task (assignee required, no stage). */
export type TTaskCreateInput = {
	projectId?: string | null;
	assigneeEmployeeId: string | null;
	title: string;
	description?: string | null;
	dueDate: string | null;
	stage?: string | null;
	fieldStartTime?: string | null;
};
/** `PUT /tasks/:id`: the project never changes. */
export type TTaskUpdateInput = Omit<TTaskCreateInput, 'projectId'>;

async function request<T>(path: string, init?: RequestInit): Promise<TApiResponse<T>> {
	const response = await fetchOrNetworkError(`${API_URL}${path}`, {
		credentials: 'include',
		headers: {
			'Accept-Language': currentLanguage(),
			...(init?.body != null ? { 'Content-Type': 'application/json' } : {}),
		},
		...init,
	});
	const envelope = (await response.json()) as TApiResponse<T>;
	if (!response.ok) throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? 'Request failed');
	return envelope;
}

const send = async <T>(path: string, method: string, body?: unknown): Promise<T> =>
	(await request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })).data as T;

const query = (params: Record<string, unknown>) => {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key, String(value));
	return search.size ? `?${search}` : '';
};

/** Every task query key starts with `['tasks']`, so one invalidation refreshes them all. */
export const tasksQueryOptions = (params: TTaskListParams) =>
	queryOptions({
		queryKey: ['tasks', params],
		queryFn: async () => {
			const envelope = (await request<TTask[]>(`/tasks${query(params)}`)) as TApiPaginatedResponse<TTask>;
			return { meta: envelope.pagination, data: envelope.data };
		},
	});

export const createTask = (input: TTaskCreateInput) => send<TTask>('/tasks', 'POST', input);
export const updateTask = (id: string, input: TTaskUpdateInput) => send<TTask>(`/tasks/${id}`, 'PUT', input);
export const setTaskStatus = (id: string, status: TTaskStatus) => send<TTask>(`/tasks/${id}/status`, 'POST', { status });
export const assignTask = (id: string, assigneeEmployeeId: string | null) => send<TTask>(`/tasks/${id}/assign`, 'POST', { assigneeEmployeeId });
export const removeTask = (id: string) => send<{ removed: true }>(`/tasks/${id}`, 'DELETE');
