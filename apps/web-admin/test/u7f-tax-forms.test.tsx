/**
 * U-7f / U-10 D6 (P7-6 form pattern) on the tax forms: Save is never disabled
 * for empty fields; an empty save words the problem under each field, sums
 * several up at the top, moves the cursor to the first one and sends nothing;
 * a refused save stays on the dialog. An unchanged tax rate edit sends
 * nothing and shows no success (F44). The API is faked at the network edge
 * (`fetch`), like `u7ceg-forms.test.tsx`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';

const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { cleanup, configure, render, screen } = await import('@testing-library/react');
const { default: userEvent } = await import('@testing-library/user-event');
const { default: i18next } = await import('i18next');
const { I18nextProvider, initReactI18next } = await import('react-i18next');
const { en } = await import('@ims-erp/locales/en');

configure({ asyncUtilTimeout: 10_000 });
const SLOW = 30_000;

/** Requests sent to the API other than reads. */
let writes: Array<{ url: string; method: string }> = [];
/** The response of the next write: `null` answers 200. */
let refusal: string | null = null;

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
	const method = (init?.method ?? 'GET').toUpperCase();
	if (method !== 'GET') {
		writes.push({ url: String(input), method });
		if (refusal) {
			return new Response(JSON.stringify({ success: false, message: refusal, errors: [{ message: refusal }] }), {
				status: 400,
				headers: { 'Content-Type': 'application/json' },
			});
		}
	}
	return new Response(JSON.stringify({ success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }), {
		status: 200,
		headers: { 'Content-Type': 'application/json' },
	});
}) as unknown as typeof fetch;

const { TaxTypeDialog } = await import('@/components/tax/tax-type-dialog');
const { TaxRecordCreateDialog } = await import('@/components/tax/tax-record-create-dialog');
const { WithholdingCreateDialog } = await import('@/components/tax/withholding-create-dialog');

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

beforeEach(() => {
	writes = [];
	refusal = null;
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

/** The Save-type button must be enabled while the form is empty (rule 1). */
async function enabledButton(name: string) {
	const button = (await screen.findByRole('button', { name })) as HTMLButtonElement;
	expect(button.disabled).toBe(false);
	return button;
}

const taxType = {
	id: 'tt-1',
	code: 'PPH23',
	name: 'PPh 23',
	taxType: 'pph',
	rate: '2.0000',
	baseType: 'gross',
	isInclusive: false,
	effectiveFrom: '2026-01-01',
	effectiveTo: null,
	isActive: true,
	inUse: false,
} as unknown as Parameters<typeof TaxTypeDialog>[0]['taxType'];

describe('TaxTypeDialog (U-7f, F43/F44)', () => {
	test('an empty save names code, kind, name, rate and start date, focuses the code and sends nothing', async () => {
		wrap(<TaxTypeDialog onClose={() => {}} />);
		expect(screen.getByText('required')).toBeTruthy();
		await userEvent.click(await enabledButton('Save'));
		expect(await screen.findByText('5 field(s) need fixing')).toBeTruthy();
		expect(screen.getAllByText(`${en.tax['types.code']} is required.`).length).toBeGreaterThan(0);
		expect(screen.getAllByText(`${en.tax['types.rate']} is required.`).length).toBeGreaterThan(0);
		expect(document.activeElement?.id).toBe('tax-type-code');
		expect((document.getElementById('tax-type-rate') as HTMLInputElement).type).toBe('number');
		expect(writes).toHaveLength(0);
		cleanup();
	}, SLOW);

	test('an unchanged edit sends nothing and says nothing was saved', async () => {
		let closed = 0;
		wrap(<TaxTypeDialog taxType={taxType} onClose={() => (closed += 1)} />);
		await userEvent.click(await enabledButton('Save'));
		expect(await screen.findByText(en.tax['types.noChanges'])).toBeTruthy();
		expect(writes).toHaveLength(0);
		expect(closed).toBe(0);
		cleanup();
	}, SLOW);

	test('a refused save stays on the dialog with the server message', async () => {
		refusal = 'The windows of PPH23 overlap.';
		let closed = 0;
		wrap(<TaxTypeDialog taxType={taxType} onClose={() => (closed += 1)} />);
		const name = document.getElementById('tax-type-name') as HTMLInputElement;
		await userEvent.clear(name);
		await userEvent.type(name, 'PPh 23 jasa');
		await userEvent.click(await enabledButton('Save'));
		expect(await screen.findByText('The windows of PPH23 overlap.')).toBeTruthy();
		expect(writes).toEqual([{ url: expect.stringContaining('/taxes/tt-1'), method: 'PATCH' }]);
		expect(closed).toBe(0);
		cleanup();
	}, SLOW);
});

describe('TaxRecordCreateDialog (U-7f, F45)', () => {
	test('Save (not "New record"); an empty save names type and base, focuses the type, sends nothing', async () => {
		wrap(<TaxRecordCreateDialog types={[taxType!]} onClose={() => {}} />);
		expect(screen.getByRole('button', { name: en.tax['records.preview'] })).toBeTruthy();
		await userEvent.click(await enabledButton('Save'));
		expect(await screen.findByText('2 field(s) need fixing')).toBeTruthy();
		expect(screen.getAllByText(`${en.tax['records.taxType']} is required.`).length).toBeGreaterThan(0);
		expect(screen.getAllByText(`${en.tax['records.taxableBase']} is required.`).length).toBeGreaterThan(0);
		expect(document.activeElement?.id).toBe('tax-record-type');
		expect(writes).toHaveLength(0);
		cleanup();
	}, SLOW);

	test('calculating the tax checks the same fields first', async () => {
		wrap(<TaxRecordCreateDialog types={[taxType!]} onClose={() => {}} />);
		await userEvent.click(screen.getByRole('button', { name: en.tax['records.preview'] }));
		expect(await screen.findByText('2 field(s) need fixing')).toBeTruthy();
		expect(writes).toHaveLength(0);
		cleanup();
	}, SLOW);
});

describe('WithholdingCreateDialog (U-10 D6, U-7f)', () => {
	test('every field is labelled; an empty save names code, tax type and both amounts and sends nothing', async () => {
		wrap(<WithholdingCreateDialog types={[taxType!]} onClose={() => {}} />);
		for (const label of [
			en.tax['withholding.code'],
			en.tax['records.taxType'],
			en.tax['withholding.counterparty'],
			en.tax['withholding.baseAmount'],
			en.tax['withholding.taxAmount'],
			en.tax['withholding.transactionDate'],
			en.tax['withholding.periodMonth'],
			en.tax['withholding.periodYear'],
			en.tax['withholding.referenceType'],
			en.tax['withholding.referenceNumber'],
			en.tax['withholding.referenceDate'],
		]) {
			expect(screen.getAllByText(label).length).toBeGreaterThan(0);
		}
		await userEvent.click(await enabledButton('Save'));
		expect(await screen.findByText('4 field(s) need fixing')).toBeTruthy();
		expect(screen.getAllByText(`${en.tax['withholding.taxAmount']} is required.`).length).toBeGreaterThan(0);
		expect(document.activeElement?.id).toBe('withholding-new-code');
		expect(writes).toHaveLength(0);
		cleanup();
	}, SLOW);
});
