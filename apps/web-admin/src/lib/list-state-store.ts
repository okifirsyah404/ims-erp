import type { TPaginationRequest } from '@ims-erp/common';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * One shared page size for every list.
 *
 * @remarks
 * The spec asks for one default across list pages; a list that needs a
 * different density declares it in its `useListState` defaults instead.
 */
export const DEFAULT_PAGE_SIZE = 20;

/** Values a dropdown/text filter can hold; `undefined` means "no filter". */
export type TListFilterValue = string | number | boolean | undefined;
export type TListFilters = Record<string, TListFilterValue>;

/** Sort direction accepted by the backend list contracts (BE-1). */
export type TListSortOrder = 'asc' | 'desc';

/** The state one list keeps while the tab is open. */
export type TListState = TPaginationRequest & {
	sort: string;
	order: TListSortOrder;
	search: string;
	filters: TListFilters;
};

/** What a list falls back to before the caller touches it. */
export type TListDefaults = {
	limit?: number;
	sort?: string;
	order?: TListSortOrder;
	filters?: TListFilters;
};

type TListStateStore = {
	lists: Record<string, TListState>;
	setPage: (listKey: string, page: number) => void;
	setLimit: (listKey: string, limit: number) => void;
	setSort: (listKey: string, sort: string, order: TListSortOrder) => void;
	setSearch: (listKey: string, search: string) => void;
	setFilters: (listKey: string, filters: TListFilters) => void;
	reset: (listKey: string) => void;
	resetAll: () => void;
};

const STORAGE_KEY = 'ims-erp.list-state';

/** Base used when a list is set before it was read. */
const BASE: TListState = {
	page: 1,
	limit: DEFAULT_PAGE_SIZE,
	sort: 'createdAt',
	order: 'desc',
	search: '',
	filters: {},
};

/**
 * One zustand store for every list's page, limit, sort, search and filters.
 *
 * @remarks
 * Persisted to `sessionStorage`, so a refresh or a trip to a detail page and
 * back keeps the list where it was, while a new tab starts clean. The URL
 * carries no list state: parameters that pick a record (`productId`) or open
 * an action (`create`) stay in the route. `resetAll()` runs on sign-out and on
 * an organization switch.
 *
 * Every setter leaves `page` at 1 when the change is a filter, the search or
 * the sort: page 5 of an old result set must never be shown for a new one.
 */
export const useListStateStore = create<TListStateStore>()(
	persist(
		(set) => ({
			lists: {},
			setPage: (listKey, page) =>
				set((state) => ({
					lists: {
						...state.lists,
						[listKey]: { ...(state.lists[listKey] ?? BASE), page: Math.max(1, page) },
					},
				})),
			setLimit: (listKey, limit) =>
				set((state) => ({
					lists: {
						...state.lists,
						[listKey]: { ...(state.lists[listKey] ?? BASE), limit, page: 1 },
					},
				})),
			setSort: (listKey, sort, order) =>
				set((state) => ({
					lists: {
						...state.lists,
						[listKey]: { ...(state.lists[listKey] ?? BASE), sort, order, page: 1 },
					},
				})),
			setSearch: (listKey, search) =>
				set((state) => ({
					lists: {
						...state.lists,
						[listKey]: { ...(state.lists[listKey] ?? BASE), search, page: 1 },
					},
				})),
			setFilters: (listKey, filters) =>
				set((state) => ({
					lists: {
						...state.lists,
						[listKey]: { ...(state.lists[listKey] ?? BASE), filters, page: 1 },
					},
				})),
			reset: (listKey) =>
				set((state) => {
					const lists = { ...state.lists };
					delete lists[listKey];
					return { lists };
				}),
			resetAll: () => {
				set({ lists: {} });
				if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(STORAGE_KEY);
			},
		}),
		{
			name: STORAGE_KEY,
			version: 1,
			storage: createJSONStorage(() => sessionStorage),
			// An older shape is dropped, not merged: a stale key would seed a
			// list with fields it no longer understands.
			migrate: () => ({ lists: {} }),
			partialize: (state) => ({ lists: state.lists }),
		},
	),
);

/** The stored state of a list, or `undefined` before it was touched. */
export function getListState(listKey: string): TListState | undefined {
	return useListStateStore.getState().lists[listKey];
}

/**
 * Writes a list's filters without being inside that list's component.
 *
 * @remarks
 * This is the replacement for a pre-filtered link such as `?kind=company`:
 * write the store, then navigate with no query string.
 */
export function setListFilters(listKey: string, filters: TListFilters): void {
	useListStateStore.getState().setFilters(listKey, filters);
}

/** Read one list and its setters, falling back to `defaults`. */
export function useListState(listKey: string, defaults: TListDefaults = {}) {
	const stored = useListStateStore((state) => state.lists[listKey]);
	const setPage = useListStateStore((state) => state.setPage);
	const setLimit = useListStateStore((state) => state.setLimit);
	const setSort = useListStateStore((state) => state.setSort);
	const setSearch = useListStateStore((state) => state.setSearch);
	const setFilters = useListStateStore((state) => state.setFilters);
	const reset = useListStateStore((state) => state.reset);

	const state: TListState = stored ?? {
		...BASE,
		limit: defaults.limit ?? DEFAULT_PAGE_SIZE,
		sort: defaults.sort ?? BASE.sort,
		order: defaults.order ?? BASE.order,
		filters: defaults.filters ?? {},
	};

	return {
		...state,
		setPage: (page: number) => setPage(listKey, page),
		setLimit: (limit: number) => setLimit(listKey, limit),
		setSort: (sort: string, order: TListSortOrder) => setSort(listKey, sort, order),
		setSearch: (search: string) => setSearch(listKey, search),
		setFilters: (filters: TListFilters) => setFilters(listKey, filters),
		reset: () => reset(listKey),
	};
}
