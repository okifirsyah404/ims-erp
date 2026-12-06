/**
 * U-7a form pattern (P7-6) on the customer forms: Save is never disabled for
 * empty fields; an empty save shows the message under each required field
 * and calls nothing. The API is faked at the network edge (`fetch`), like
 * `investor-pay-dialog.test.tsx`; happy-dom comes from `test/setup-dom.ts`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { cleanup, configure, render, screen } = await import('@testing-library/react');
const { default: userEvent } = await import('@testing-library/user-event');
const { default: i18next } = await import('i18next');
const { I18nextProvider, initReactI18next } = await import('react-i18next');
const { en } = await import('@ims-erp/locales/en');

configure({ asyncUtilTimeout: 10_000 });
const SLOW = 30_000;

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
	const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
	if (url.pathname.includes('/locations/')) {
		return new Response(JSON.stringify({ success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }), {
			status: 200,
			headers: { 'Content-Type': 'application/json' },
		});
	}
	return new Response(JSON.stringify({ message: 'not faked' }), { status: 404 });
}) as typeof fetch;

const { AddressFormDialog } = await import('@/components/crm/address-form-dialog');
const { CustomerFormDialog } = await import('@/components/crm/customer-form-dialog');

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

function wrap(node: React.ReactNode) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	return render(
		<QueryClientProvider client={client}>
			<I18nextProvider i18n={i18n}>{node}</I18nextProvider>
		</QueryClientProvider>,
	);
}

describe('AddressFormDialog (F5)', () => {
	test('an empty save shows the address message and saves nothing', async () => {
		const saved: unknown[] = [];
		wrap(<AddressFormDialog kinds={['billing', 'shipping']} submitting={false} onClose={() => {}} onSave={(values) => saved.push(values)} />);
		const save = await screen.findByRole('button', { name: 'Save' });
		expect((save as HTMLButtonElement).disabled).toBe(false);
		await userEvent.click(save);
		expect(await screen.findByText('Address is required.')).toBeTruthy();
		expect(saved).toHaveLength(0);
		expect(document.activeElement?.id).toBe('address-line');
		cleanup();
	}, SLOW);

	test('a filled address is saved', async () => {
		const saved: Array<{ addressLine: string }> = [];
		wrap(<AddressFormDialog kinds={['billing']} submitting={false} onClose={() => {}} onSave={(values) => saved.push(values)} />);
		await userEvent.type(await screen.findByLabelText(/^Address/), 'Jl. Merdeka 1');
		await userEvent.click(screen.getByRole('button', { name: 'Save' }));
		expect(saved[0]?.addressLine).toBe('Jl. Merdeka 1');
		cleanup();
	}, SLOW);
});

describe('CustomerFormDialog (F3)', () => {
	test('an empty save lists the problems and shows each under its field', async () => {
		const saved: unknown[] = [];
		wrap(<CustomerFormDialog customer={null} submitting={false} onClose={() => {}} onSave={(input) => saved.push(input)} />);
		const save = await screen.findByRole('button', { name: 'Save' });
		expect((save as HTMLButtonElement).disabled).toBe(false);
		await userEvent.click(save);
		expect((await screen.findAllByText('Name is required.')).length).toBeGreaterThan(0);
		expect(screen.getAllByText('Email is required.').length).toBeGreaterThan(0);
		expect(document.querySelector('[data-slot="form-error-summary"]')).not.toBeNull();
		expect(saved).toHaveLength(0);
		cleanup();
	}, SLOW);
});
