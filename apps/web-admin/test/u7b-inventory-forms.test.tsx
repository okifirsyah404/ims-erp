/**
 * U-7b (F60, F65, F66): inventory forms follow the P7-6 pattern - Save is
 * never disabled for empty fields; saving an empty form shows the message
 * under each field and sends nothing. The API is faked at the network edge
 * (`fetch`); happy-dom comes from `test/setup-dom.ts`.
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

const { WarehouseForm } = await import('@/components/inventory/warehouse-form');
const { AdjustmentRejectDialog } = await import('@/components/inventory/adjustment-decision-dialogs');
const { toSlug } = await import('@/lib/slug');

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

describe('warehouse form (F60)', () => {
	test(
		'empty save shows the summary and a message per field, sends nothing',
		async () => {
			const sent: unknown[] = [];
			const view = wrap(<WarehouseForm submitting={false} onSubmit={(input) => sent.push(input)} onCancel={() => {}} />);
			const save = screen.getByRole('button', { name: 'Save' });
			expect((save as HTMLButtonElement).disabled).toBe(false);
			await userEvent.click(save);
			await waitFor(() => expect(screen.getAllByText('Code is required.').length).toBeGreaterThan(0));
			expect(screen.getAllByText('Name is required.').length).toBeGreaterThan(0);
			expect(document.querySelector('[data-slot="form-error-summary"]')?.textContent).toContain('2');
			expect(sent).toHaveLength(0);
			// Cancel sits left of the action.
			const buttons = screen.getAllByRole('button').map((button) => button.textContent);
			expect(buttons.indexOf('Cancel')).toBeLessThan(buttons.indexOf('Save'));
			view.unmount();
		},
		SLOW,
	);
});

describe('adjustment reject dialog (F65)', () => {
	test(
		'an empty reason is refused under the field',
		async () => {
			const reasons: string[] = [];
			const view = wrap(<AdjustmentRejectDialog code='ADJ-1' submitting={false} onConfirm={(reason) => reasons.push(reason)} onClose={() => {}} />);
			const reject = await screen.findByRole('button', { name: 'Reject' });
			expect((reject as HTMLButtonElement).disabled).toBe(false);
			await userEvent.click(reject);
			await waitFor(() => expect(screen.getByText(/is required\./)).toBeTruthy());
			expect(reasons).toHaveLength(0);
			view.unmount();
		},
		SLOW,
	);
});

describe('category link code (F66)', () => {
	test('follows the name', () => {
		expect(toSlug('Kabel & Material Listrik')).toBe('kabel-material-listrik');
		expect(toSlug('  Access Controllers ')).toBe('access-controllers');
	});
});
