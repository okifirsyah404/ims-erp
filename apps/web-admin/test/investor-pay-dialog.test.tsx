/**
 * "Pay" dialog of the investor payouts (ERP-0254, decision 6): the cash/bank
 * account is required, and a complete form posts the payout body to the
 * route of its kind. The API is faked at the network edge (`fetch`), like
 * `account-combobox.test.tsx`; happy-dom comes from `test/setup-dom.ts`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { cleanup, configure, render, screen, waitFor } = await import('@testing-library/react');
const { default: userEvent } = await import('@testing-library/user-event');
const { default: i18next } = await import('i18next');
const { I18nextProvider, initReactI18next } = await import('react-i18next');
const { en } = await import('@ims-erp/locales/en');

configure({ asyncUtilTimeout: 10_000 });
const SLOW = 30_000;

type TCall = { method: string; path: string; body: unknown };
const calls: TCall[] = [];

const ACCOUNTS = [
	{ id: 'cba-1', code: '1-1110', name: 'Kas Kecil', isActive: true, currentBalance: 0 },
	{ id: 'cba-2', code: '1-1120', name: 'Bank BCA', isActive: true, currentBalance: 0 },
	{ id: 'cba-3', code: '1-1130', name: 'Bank Lama', isActive: false, currentBalance: 0 },
];

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
	const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
	const method = init?.method ?? 'GET';
	calls.push({ method, path: url.pathname, body: init?.body ? JSON.parse(String(init.body)) : undefined });
	const json = (data: unknown) =>
		new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'Content-Type': 'application/json' } });
	if (url.pathname.endsWith('/finance/cash-banks/accounts')) return json(ACCOUNTS);
	if (method === 'POST' && url.pathname.endsWith('/pay')) return json({ id: 'pay-1' });
	return new Response(JSON.stringify({ message: 'not faked' }), { status: 404 });
}) as typeof fetch;

const { InvestorPayDialog, payInputFrom } = await import('@/components/investor/investor-pay-dialog');
const { payPath } = await import('@/lib/investor-api');

const i18n = i18next.createInstance();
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

afterAll(() => {
	cleanup();
	globalThis.fetch = realFetch;
});

const TARGET = {
	kind: 'installment' as const,
	id: 'inst-1',
	code: 'AGR-0002 #3',
	investorName: 'Budi Santoso',
	amount: 1_010_000_000,
};

function renderDialog() {
	let closed = 0;
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	render(
		<QueryClientProvider client={client}>
			<I18nextProvider i18n={i18n}>
				<InvestorPayDialog target={TARGET} onClose={() => (closed += 1)} />
			</I18nextProvider>
		</QueryClientProvider>,
	);
	return { closed: () => closed };
}

describe('payout route and body', () => {
	test('each payable kind posts to its own route', () => {
		expect(payPath('withdrawal', 'f1')).toBe('/investors/funds/f1/pay');
		expect(payPath('installment', 'i1')).toBe('/investors/installments/i1/pay');
		expect(payPath('profit_share', 'l1')).toBe('/investors/profit-sharing/lines/l1/pay');
		expect(payPath('settlement', 's1')).toBe('/investors/project-settlements/s1/pay');
	});

	test('the account and the date are required; a blank reference is sent as null', () => {
		expect(payInputFrom({ date: '', accountId: '', method: 'cash', reference: '' })).toEqual({
			errors: { date: true, account: true },
			input: null,
		});
		expect(payInputFrom({ date: '2026-12-02', accountId: 'cba-1', method: 'cash', reference: '  ' }).input).toEqual({
			paymentDate: '2026-12-02',
			cashBankAccountId: 'cba-1',
			paymentMethod: 'cash',
			referenceNumber: null,
		});
	});
});

describe('InvestorPayDialog', () => {
	test('paying without a cash/bank account shows the error and sends nothing', async () => {
		renderDialog();
		await userEvent.click(await screen.findByRole('button', { name: /^Pay Rp\s10\.100\.000,00$/ }));
		expect(await screen.findByText('Cash/bank account is required.')).toBeTruthy();
		expect(calls.some((call) => call.method === 'POST')).toBe(false);
		cleanup();
	}, SLOW);

	test('a complete form posts the payout to the installment route and closes', async () => {
		const dialog = renderDialog();
		const trigger = document.getElementById('investor-pay-account');
		expect(trigger).not.toBeNull();
		await userEvent.click(trigger!);
		// Only active accounts are offered.
		expect(screen.queryByRole('option', { name: '1-1130 — Bank Lama' })).toBeNull();
		await userEvent.click(await screen.findByRole('option', { name: '1-1120 — Bank BCA' }));
		await userEvent.type(document.getElementById('investor-pay-reference')!, 'TRF-778');
		await userEvent.click(screen.getByRole('button', { name: /^Pay Rp\s10\.100\.000,00$/ }));
		await waitFor(() => expect(dialog.closed()).toBe(1));
		const post = calls.find((call) => call.method === 'POST');
		expect(post?.path).toBe('/investors/installments/inst-1/pay');
		expect(post?.body).toMatchObject({ cashBankAccountId: 'cba-2', paymentMethod: 'bank_transfer', referenceNumber: 'TRF-778' });
		const body = post?.body as { paymentDate?: string } | undefined;
		expect(body?.paymentDate ?? '').toMatch(/^\d{4}-\d{2}-\d{2}$/);
		cleanup();
	}, SLOW);
});
