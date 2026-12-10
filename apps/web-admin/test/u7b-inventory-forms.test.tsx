/**
 * U-7b (F60, F65, F66): inventory forms follow the P7-6 pattern - Save is
 * never disabled for empty fields; saving an empty form shows the message
 * under each field and sends nothing. The API is faked at the network edge
 * (`fetch`); happy-dom comes from `test/setup-dom.ts`.
 */
import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';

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

// The create dialog navigates to the new warehouse; no router in this harness.
const router = await import('@tanstack/react-router');
mock.module('@tanstack/react-router', () => ({ ...router, useNavigate: () => () => undefined }));
const { CreateWarehouseDialog } = await import('@/components/inventory/create-warehouse-dialog');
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

describe('warehouse create dialog (F60, WA-7-1)', () => {
	test(
		'an empty first step shows the summary and a message per field and stays on the step',
		async () => {
			// The two-step dialog replaced the warehouse form page (ERP-0312).
			const view = wrap(<CreateWarehouseDialog open onOpenChange={() => {}} />);
			const next = await screen.findByRole('button', { name: /Next/ });
			expect((next as HTMLButtonElement).disabled).toBe(false);
			await userEvent.click(next);
			await waitFor(() => expect(screen.getAllByText('Code is required.').length).toBeGreaterThan(0));
			expect(screen.getAllByText('Name is required.').length).toBeGreaterThan(0);
			expect(document.querySelector('[data-slot="form-error-summary"]')?.textContent).toContain('2');
			// Still on the data step: the code input is there, the address step is not.
			expect(document.getElementById('warehouse-code')).toBeTruthy();
			expect(document.getElementById('warehouse-address-label')).toBeNull();
			// Cancel sits left of the action.
			const buttons = screen.getAllByRole('button').map((button) => button.textContent);
			expect(buttons.indexOf('Cancel')).toBeLessThan(buttons.findIndex((text) => text?.includes('Next')));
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
