import { beforeEach, describe, expect, test } from 'bun:test';
import {
	DEFAULT_PAGE_SIZE,
	getListState,
	setListFilters,
	useListStateStore,
} from '@/lib/list-state-store';

describe('list-state store', () => {
	beforeEach(() => {
		useListStateStore.getState().resetAll();
	});

	test('a list starts at page 1 with the shared page size', () => {
		const state = getListState('sales.invoices');
		expect(state).toBeUndefined();
		expect(DEFAULT_PAGE_SIZE).toBe(20);
	});

	test('a filter, search or sort change resets the page', () => {
		const store = useListStateStore.getState();
		store.setPage('sales.invoices', 5);
		expect(getListState('sales.invoices')?.page).toBe(5);

		store.setFilters('sales.invoices', { status: 'draft' });
		expect(getListState('sales.invoices')?.page).toBe(1);
		store.setPage('sales.invoices', 4);
		store.setSearch('sales.invoices', 'acme');
		expect(getListState('sales.invoices')?.page).toBe(1);
		store.setPage('sales.invoices', 3);
		store.setSort('sales.invoices', 'code', 'asc');
		expect(getListState('sales.invoices')).toMatchObject({ page: 1, sort: 'code', order: 'asc' });
	});

	test('lists are isolated from each other', () => {
		const store = useListStateStore.getState();
		store.setPage('sales.invoices', 3);
		store.setPage('crm.customers', 2);
		expect(getListState('sales.invoices')?.page).toBe(3);
		expect(getListState('crm.customers')?.page).toBe(2);
	});

	test('setListFilters writes without a component (pre-filtered navigation)', () => {
		setListFilters('crm.customers', { kind: 'company' });
		expect(getListState('crm.customers')).toMatchObject({
			page: 1,
			filters: { kind: 'company' },
		});
	});

	test('resetAll clears every list and the sessionStorage entry', () => {
		useListStateStore.getState().setPage('sales.invoices', 2);
		useListStateStore.getState().resetAll();
		expect(useListStateStore.getState().lists).toEqual({});
		expect(sessionStorage.getItem('ims-erp.list-state')).toBeNull();
	});
});
