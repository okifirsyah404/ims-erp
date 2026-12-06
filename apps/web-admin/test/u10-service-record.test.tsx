/**
 * U-10 D4: the service-records page logs a service record through a dialog
 * with the P7-6 form pattern. An empty save names the asset under the field,
 * moves the cursor to it and sends nothing; a refused save stays on the form.
 * The API is faked at the network edge (`fetch`), like `u7ceg-forms.test.tsx`.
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

let posts = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
	if (init?.method === 'POST') posts += 1;
	return new Response(JSON.stringify({ success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }), {
		status: 200,
		headers: { 'Content-Type': 'application/json' },
	});
}) as unknown as typeof fetch;

const { ServiceRecordDialog } = await import('@/components/assets/asset-service-record-list');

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

describe('ServiceRecordDialog (U-10 D4)', () => {
	test('an empty save names the asset, focuses it and sends nothing; Save stays enabled', async () => {
		posts = 0;
		wrap(<ServiceRecordDialog onClose={() => {}} />);
		expect(screen.getByText(en.common['form.requiredLegend'])).toBeTruthy();
		const save = (await screen.findByRole('button', { name: en.common['action.save'] })) as HTMLButtonElement;
		expect(save.disabled).toBe(false);
		await userEvent.click(save);
		expect(await screen.findByText('Asset is required.')).toBeTruthy();
		expect(document.activeElement?.id).toBe('service-asset');
		expect(posts).toBe(0);
		cleanup();
	}, SLOW);

	test('every field has a label and the cost is a rupiah input', async () => {
		wrap(<ServiceRecordDialog onClose={() => {}} />);
		for (const key of ['service.type', 'service.status', 'service.scheduledDate', 'service.performedDate', 'service.vendor', 'service.nextServiceDate', 'service.notes'] as const) {
			expect(screen.getAllByText(en.assets[key]).length).toBeGreaterThan(0);
		}
		expect(screen.getByText('Rp')).toBeTruthy();
		cleanup();
	}, SLOW);
});
