/**
 * U-7f part 2 (P7-6 form pattern) on the payables, expense, period and
 * investor forms: Save is never disabled for empty fields; an empty save
 * words the problem under each field, sums several up at the top, moves the
 * cursor to the first one and sends nothing; a refused save stays on the
 * form. The API is faked at the network edge (`fetch`): reads answer an empty
 * list, writes answer a refusal. `useNavigate` is replaced like in
 * `u7ceg-forms.test.tsx`.
 */
import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';
import * as routerModule from '@tanstack/react-router';

mock.module('@tanstack/react-router', () => ({
	...routerModule,
	useNavigate: () => () => Promise.resolve(),
}));

const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { cleanup, configure, render, screen } = await import('@testing-library/react');
const { default: userEvent } = await import('@testing-library/user-event');
const { default: i18next } = await import('i18next');
const { I18nextProvider, initReactI18next } = await import('react-i18next');
const { en } = await import('@ims-erp/locales/en');

configure({ asyncUtilTimeout: 10_000 });
const SLOW = 30_000;

/** Every write the forms send; an empty save must leave it empty. */
const writes: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
	const method = (init?.method ?? 'GET').toUpperCase();
	if (method !== 'GET') {
		writes.push(`${method} ${String(input)}`);
		return new Response(
			JSON.stringify({ success: false, message: 'Period refused by the server.', errors: [{ message: 'Period refused by the server.' }] }),
			{ status: 422, headers: { 'Content-Type': 'application/json' } },
		);
	}
	return new Response(JSON.stringify({ success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }), {
		status: 200,
		headers: { 'Content-Type': 'application/json' },
	});
}) as unknown as typeof fetch;

const { BillFormDialog } = await import('@/components/finance/bill-form-dialog');
const { ExpenseFormDialog } = await import('@/components/finance/expense-form-dialog');
const { PeriodDialog } = await import('@/components/finance/period-dialog');
const { InvestorFormDialog } = await import('@/components/investor/investor-form-dialog');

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
	mock.module('@tanstack/react-router', () => routerModule);
});

function wrap(node: React.ReactNode) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
	return render(
		<QueryClientProvider client={client}>
			<I18nextProvider i18n={i18n}>{node}</I18nextProvider>
		</QueryClientProvider>,
	);
}

/** The Save-type button must be enabled while the form is empty (rule 1). */
async function enabledButton(name: string) {
	const button = (await screen.findByRole('button', { name })) as HTMLButtonElement;
	expect(button.disabled).toBe(false);
	return button;
}

describe('BillFormDialog (U-7f, F36)', () => {
	test('names its action, explains the bill, and an empty save names supplier and subtotal without sending', async () => {
		writes.length = 0;
		wrap(<BillFormDialog onClose={() => {}} />);
		// New key `finance:bills.createDescription` (English value written literally).
		expect(screen.getByText('Draft bill for a supplier invoice. It posts to payables only when you record it.')).toBeTruthy();
		expect(screen.queryByText(en.finance['payables.description'])).toBeNull();
		await userEvent.click(await enabledButton(en.finance['bills.fromOrder.create']));
		expect(await screen.findAllByText(`${en.finance['aging.party.supplier']} is required.`)).toBeTruthy();
		expect(screen.getAllByText(`${en.finance['bills.subtotal']} is required.`).length).toBeGreaterThan(0);
		expect(screen.getByText('2 field(s) need fixing')).toBeTruthy();
		expect(document.activeElement?.id).toBe('bill-supplier');
		expect(writes).toEqual([]);
		cleanup();
	}, SLOW);
});

describe('ExpenseFormDialog (U-7f, F38)', () => {
	test('employee and project are labelled pickers; an empty save names employee, account and amount', async () => {
		writes.length = 0;
		wrap(<ExpenseFormDialog open onOpenChange={() => {}} />);
		expect(screen.getByLabelText(new RegExp(en.finance['freelanceWage.project']))).toBeTruthy();
		await userEvent.click(await enabledButton(en.finance['expenses.save']));
		expect(await screen.findByText('3 field(s) need fixing')).toBeTruthy();
		expect(screen.getAllByText(`${en.finance['expenses.employee']} is required.`).length).toBeGreaterThan(0);
		expect(screen.getAllByText(`${en.finance['expenses.amount']} is required.`).length).toBeGreaterThan(0);
		expect(document.activeElement?.id).toBe('expense-employee');
		expect(writes).toEqual([]);
		cleanup();
	}, SLOW);
});

describe('InvestorFormDialog (U-7f, F46)', () => {
	test('an empty save focuses the name, sums the errors up and calls nothing', async () => {
		let created = 0;
		wrap(<InvestorFormDialog investor={null} onClose={() => {}} onCreate={async () => void (created += 1)} />);
		expect(screen.getByText(en.finance['investor.form.sectionCapital'])).toBeTruthy();
		await userEvent.click(await enabledButton('Save'));
		expect(await screen.findByText(/field\(s\) need fixing/)).toBeTruthy();
		expect(document.activeElement?.id).toBe('investor-name');
		expect(created).toBe(0);
		cleanup();
	}, SLOW);
});

describe('PeriodDialog (U-7f, F41)', () => {
	test('the month is picked by name; a wrong year is named; a refused save stays on the dialog', async () => {
		writes.length = 0;
		let closed = 0;
		wrap(<PeriodDialog defaultYear={2026} defaultMonth={3} onClose={() => (closed += 1)} />);
		expect(screen.getByText('March')).toBeTruthy();
		const year = document.getElementById('period-year') as HTMLInputElement;
		await userEvent.clear(year);
		await userEvent.type(year, '26');
		await userEvent.click(await enabledButton(en.finance['periods.create']));
		expect(await screen.findByText(`${en.finance['closing.year']} is not valid. Example: 2026.`)).toBeTruthy();
		expect(writes).toEqual([]);
		await userEvent.clear(year);
		await userEvent.type(year, '2026');
		await userEvent.click(screen.getByRole('button', { name: en.finance['periods.create'] }));
		expect(await screen.findByText('Period refused by the server.')).toBeTruthy();
		expect(writes.length).toBe(1);
		expect(closed).toBe(0);
		cleanup();
	}, SLOW);
});
