/**
 * U-7b (P7-6 form pattern) on the procurement forms: Save is never disabled
 * for empty fields; an empty save shows the error under each field, the
 * summary when there are several, and sends nothing. A refused request stays
 * on the dialog. The API is faked at the network edge (`fetch`), like
 * `investor-pay-dialog.test.tsx`; happy-dom comes from `test/setup-dom.ts`.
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

const realFetch = globalThis.fetch;
globalThis.fetch = (async () =>
	new Response(JSON.stringify({ success: true, data: [] }), {
		status: 200,
		headers: { 'Content-Type': 'application/json' },
	})) as unknown as typeof fetch;

const { SupplierFormDialog } = await import('@/components/procurement/supplier-form-dialog');
const { ReasonDialog } = await import('@/components/procurement/reason-dialog');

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

describe('SupplierFormDialog', () => {
	test('an empty save shows the name error, keeps Save enabled and saves nothing', async () => {
		let saved = 0;
		wrap(<SupplierFormDialog supplier={null} canSeeBank={false} submitting={false} onClose={() => {}} onSave={() => (saved += 1)} />);
		const save = await screen.findByRole('button', { name: 'Save' });
		expect((save as HTMLButtonElement).disabled).toBe(false);
		expect(screen.getByText('required')).toBeTruthy();
		await userEvent.click(save);
		expect(await screen.findByText('Name is required.')).toBeTruthy();
		expect(document.activeElement?.id).toBe('supplier-name');
		expect(saved).toBe(0);
		cleanup();
	}, SLOW);

	test('a wrong e-mail and website are named with the summary; a server refusal stays on the form', async () => {
		wrap(
			<SupplierFormDialog
				supplier={null}
				canSeeBank={false}
				submitting={false}
				formMessage='Supplier name already exists.'
				onClose={() => {}}
				onSave={() => {}}
			/>,
		);
		expect(await screen.findByText('Supplier name already exists.')).toBeTruthy();
		await userEvent.type(document.getElementById('supplier-website')!, 'nope');
		await userEvent.type(document.getElementById('supplier-email')!, 'nope');
		await userEvent.click(screen.getByRole('button', { name: 'Save' }));
		expect(await screen.findByText('3 field(s) need fixing')).toBeTruthy();
		expect(screen.getAllByText(/Email address is not valid/).length).toBeGreaterThan(0);
		cleanup();
	}, SLOW);
});

describe('ReasonDialog', () => {
	test('the reason is required, the button says the decision and a refusal stays on the dialog', async () => {
		const reasons: string[] = [];
		wrap(
			<ReasonDialog
				id='test-reason'
				title='Reject purchase order'
				confirmLabel='Reject'
				onClose={() => {}}
				onConfirm={async (reason) => {
					reasons.push(reason);
					throw new Error('Already decided.');
				}}
			/>,
		);
		const reject = await screen.findByRole('button', { name: 'Reject' });
		expect((reject as HTMLButtonElement).disabled).toBe(false);
		await userEvent.click(reject);
		expect(await screen.findByText('Reason is required.')).toBeTruthy();
		expect(reasons).toEqual([]);
		await userEvent.type(document.getElementById('test-reason')!, 'Wrong price');
		await userEvent.click(reject);
		await waitFor(() => expect(reasons).toEqual(['Wrong price']));
		expect(await screen.findByText('Already decided.')).toBeTruthy();
		cleanup();
	}, SLOW);
});
