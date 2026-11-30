/**
 * Searchable account picker (M09-2, OB2, ERP-0211). Runs against a DOM
 * (happy-dom, registered for this file only) so typing really drives the
 * server search; the API is an in-memory chart of 179 accounts.
 */
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

GlobalRegistrator.register();

const { QueryClient, QueryClientProvider, onlineManager } = await import('@tanstack/react-query');

// React Query pauses queries while it believes the browser is offline
// (`networkMode: 'online'`, read from happy-dom's `navigator.onLine` and its
// online/offline events). On CI that left every query paused and the picker
// empty (flaky on PR #212 and on `main` after it); the fake API below never
// needs a network, so the tests do not depend on that state.
onlineManager.setOnline(true);
const { cleanup, configure, render, screen, waitFor } = await import('@testing-library/react');

// CI runners with coverage instrumentation are much slower than a dev
// machine: the 1 s default of findBy/waitFor timed out there (PR #212).
configure({ asyncUtilTimeout: 10_000 });
const SLOW = 30_000;
const { default: userEvent } = await import('@testing-library/user-event');
const { default: i18n } = await import('i18next');
const { initReactI18next } = await import('react-i18next');
const { en } = await import('@ims-erp/locales/en');
const financeApi = await import('@/lib/finance-api');

type TParams = Parameters<typeof financeApi.accountsQueryOptions>[0];

/** 99 core-like accounts + 80 demo detail accounts, like the dev seeder. */
const CHART: financeApi.TAccount[] = [
	...['Kas Kecil', 'Kas di Bank BCA', 'Kas di Bank Mandiri'].map((name, index) => ({ code: `1-11${index + 1}0`, name, accountType: 'asset' as const })),
	...Array.from({ length: 96 }, (_, index) => ({ code: `5-${String(1000 + index)}`, name: `Beban Pokok ${index + 1}`, accountType: 'expense' as const })),
	...Array.from({ length: 80 }, (_, index) => ({ code: `6-9${String(index + 1).padStart(3, '0')}`, name: `Beban Rinci ${index + 1}`, accountType: 'expense' as const })),
].map((row, index) => ({
	...row,
	id: `acc-${String(index + 1).padStart(3, '0')}`,
	organizationId: 'org-1',
	normalBalance: 'debit' as const,
	parentAccountId: null,
	level: 2,
	isPostable: true,
	isSystem: false,
	isActive: true,
	cashFlowCategory: null,
	description: null,
}));

const calls: TParams[] = [];

/** What the server does with `accountListQuerySchema` (search on code/name, ids, filters, limit). */
function serve(params: TParams) {
	const search = params.search?.toLowerCase();
	const rows = CHART.filter(
		(row) =>
			(!params.ids || params.ids.includes(row.id)) &&
			(!params.accountType || row.accountType === params.accountType) &&
			(!search || row.code.toLowerCase().includes(search) || row.name.toLowerCase().includes(search)),
	);
	return {
		rows: rows.slice(0, params.limit),
		pagination: { page: 1, limit: params.limit, total: rows.length, totalPages: Math.ceil(rows.length / params.limit) },
	};
}

/**
 * The API is faked at the network edge (`fetch`), not with `mock.module`:
 * another test file may already have loaded the real `finance-api` through
 * the shared module cache, which would make a module mock a no-op.
 */
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
	const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
	if (!url.pathname.endsWith('/finance/ledger/accounts')) {
		return new Response(JSON.stringify({ message: 'not faked' }), { status: 404 });
	}
	const query = url.searchParams;
	const params: TParams = {
		page: Number(query.get('page') ?? 1),
		limit: Number(query.get('limit') ?? 50),
		...(query.get('accountType') ? { accountType: query.get('accountType') as financeApi.TAccountType } : {}),
		...(query.get('search') ? { search: query.get('search')! } : {}),
		...(query.get('ids') ? { ids: query.get('ids')!.split(',') } : {}),
		...(query.get('isActive') ? { isActive: query.get('isActive') === 'true' } : {}),
		...(query.get('isPostable') ? { isPostable: query.get('isPostable') === 'true' } : {}),
	};
	calls.push(params);
	const { rows, pagination } = serve(params);
	return new Response(JSON.stringify({ success: true, data: rows, pagination }), {
		status: 200,
		headers: { 'Content-Type': 'application/json' },
	});
}) as typeof fetch;

const { AccountCombobox } = await import('@/components/finance/account-combobox');
const { accountSearchParams, ACCOUNT_SEARCH_LIMIT, EXPENSE_ACCOUNT_FILTER } = await import('@/components/finance/account-picker');

beforeAll(async () => {
	await i18n.use(initReactI18next).init({
		lng: 'en',
		fallbackLng: 'en',
		resources: { en },
		defaultNS: 'common',
		keySeparator: false,
		interpolation: { escapeValue: false },
	});
});

afterAll(async () => {
	cleanup();
	globalThis.fetch = realFetch;
	await GlobalRegistrator.unregister();
});

function renderPicker(props: Partial<Parameters<typeof AccountCombobox>[0]> = {}) {
	const picked: (string | null)[] = [];
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false, networkMode: 'always' } },
	});
	render(
		<QueryClientProvider client={client}>
			<AccountCombobox value={null} onChange={(account) => picked.push(account?.id ?? null)} ariaLabel='account' {...props} />
		</QueryClientProvider>,
	);
	return { picked, input: screen.getByRole('combobox', { name: 'account' }) };
}

describe('accountSearchParams', () => {
	test('sends the trimmed text as search, a page of at most 100, and keeps the filters', () => {
		expect(accountSearchParams('  kas ', EXPENSE_ACCOUNT_FILTER)).toEqual({
			page: 1,
			limit: ACCOUNT_SEARCH_LIMIT,
			accountType: 'expense',
			isActive: true,
			isPostable: true,
			search: 'kas',
		});
		expect(ACCOUNT_SEARCH_LIMIT).toBeLessThanOrEqual(100);
		expect(accountSearchParams('   ')).not.toHaveProperty('search');
	});
});

describe('AccountCombobox', () => {
	test('typing "kas" searches the server and lists the matching cash accounts', async () => {
		const { input } = renderPicker();
		await userEvent.type(input, 'kas');
		await waitFor(() => expect(calls.some((params) => params.search === 'kas')).toBe(true));
		await waitFor(() => expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
			'1-1110 — Kas Kecil',
			'1-1120 — Kas di Bank BCA',
			'1-1130 — Kas di Bank Mandiri',
		]));
		expect(calls.every((params) => params.limit <= 100)).toBe(true);
		cleanup();
	}, SLOW);

	test('account 150 (outside the first 100) is found by search and picked by id', async () => {
		const target = CHART[149]!;
		expect(serve({ page: 1, limit: 100 }).rows.some((row) => row.id === target.id)).toBe(false);
		const { input, picked } = renderPicker({ filter: EXPENSE_ACCOUNT_FILTER });
		await userEvent.type(input, target.code);
		const option = await screen.findByRole('option', { name: `${target.code} — ${target.name}` });
		await userEvent.click(option);
		await waitFor(() => expect(picked).toEqual([target.id]));
		expect(calls.some((params) => params.search === target.code && params.accountType === 'expense')).toBe(true);
		cleanup();
	}, SLOW);

	test('a value held only by id shows its label through the ids lookup', async () => {
		const target = CHART[170]!;
		const { input } = renderPicker({ value: target.id });
		await waitFor(() => expect((input as HTMLInputElement).value).toBe(`${target.code} — ${target.name}`));
		expect(calls.some((params) => params.ids?.includes(target.id))).toBe(true);
		cleanup();
	}, SLOW);

	test('a code-keyed value (expense lines) resolves through a code search', async () => {
		const target = CHART[160]!;
		const { input } = renderPicker({ value: target.code, valueKey: 'code' });
		await waitFor(() => expect((input as HTMLInputElement).value).toBe(`${target.code} — ${target.name}`));
		cleanup();
	}, SLOW);
});
