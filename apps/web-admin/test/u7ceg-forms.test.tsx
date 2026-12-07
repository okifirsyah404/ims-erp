/**
 * U-7c / U-7e / U-7g (P7-6 form pattern) on the licensing, project, ticket,
 * asset and settings forms: Save is never disabled for empty fields; an empty
 * save words the problem under each field, sums several up at the top, moves
 * the cursor to the first one and sends nothing; a refused save stays on the
 * form. The API is faked at the network edge (`fetch`) and `useNavigate` is
 * replaced (the dialogs call it at the top), like `u7a-sales-forms.test.tsx`.
 */
import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';
import * as routerModule from '@tanstack/react-router';

mock.module('@tanstack/react-router', () => ({
	...routerModule,
	useNavigate: () => () => Promise.resolve(),
}));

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
	new Response(JSON.stringify({ success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }), {
		status: 200,
		headers: { 'Content-Type': 'application/json' },
	})) as unknown as typeof fetch;

const { ContractForm } = await import('@/components/licensing/contract-form');
const { ProjectCreateDialog } = await import('@/components/projects/project-create-dialog');
const { TicketCreateDialog } = await import('@/components/projects/ticket-create-dialog');
const { BastForm } = await import('@/components/projects/bast-form');
const { AssetCategoryFormDialog } = await import('@/components/assets/asset-category-form-dialog');
const { BorrowingForm } = await import('@/components/assets/borrowing-form');
const { NumberingDialog } = await import('@/components/settings/numbering-settings');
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
	mock.module('@tanstack/react-router', () => routerModule);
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

describe('ContractForm (U-7c, F54)', () => {
	test('an empty save names customer and application, focuses the customer and sends nothing', async () => {
		let sent = 0;
		wrap(<ContractForm submitLabel='Save draft' onCancel={() => {}} onSubmit={async () => void (sent += 1)} />);
		expect(screen.getByText('required')).toBeTruthy();
		await userEvent.click(await enabledButton('Save draft'));
		expect(await screen.findAllByText('Customer is required.')).toBeTruthy();
		expect(screen.getAllByText('Application is required.').length).toBeGreaterThan(0);
		expect(screen.getByText('2 field(s) need fixing')).toBeTruthy();
		expect(document.activeElement?.id).toBe('contract-customer');
		expect(sent).toBe(0);
		cleanup();
	}, SLOW);

	test('a refused save stays on the form', async () => {
		const initial = {
			id: 'c-1',
			code: 'LIC-1',
			customerId: 'cus-1',
			customerName: 'PT A',
			licenseApplicationId: 'app-1',
			applicationCode: 'APP',
			applicationName: 'App',
			applicationSource: 'own',
			packageName: null,
			orderId: null,
			startDate: null,
			endDate: null,
			billingCycle: 'annual',
			contractValue: 0,
			status: 'draft',
			renewedFromContractId: null,
			notes: null,
			terminationReason: null,
			isExpired: false,
			isDue: false,
			daysLeft: null,
			graceEndsOn: null,
		} as const;
		wrap(
			<ContractForm
				initial={initial}
				submitLabel='Save draft'
				onCancel={() => {}}
				onSubmit={async () => {
					throw new Error('Contract value is out of range.');
				}}
			/>,
		);
		await userEvent.click(await enabledButton('Save draft'));
		expect(await screen.findByText('Contract value is out of range.')).toBeTruthy();
		cleanup();
	}, SLOW);
});

describe('ProjectCreateDialog (U-7e, F48)', () => {
	test('one deal picker; an empty save names deal and PIC', async () => {
		wrap(<ProjectCreateDialog open onOpenChange={() => {}} />);
		expect(screen.queryByLabelText('Search deal')).toBeNull();
		await userEvent.click(await enabledButton('Create project'));
		expect(await screen.findAllByText('Deal (sales order) is required.')).toBeTruthy();
		expect(screen.getAllByText('Project PIC is required.').length).toBeGreaterThan(0);
		expect(document.activeElement?.id).toBe('project-deal');
		cleanup();
	}, SLOW);
});

describe('TicketCreateDialog (U-7e, F53)', () => {
	test('customer, reporter and complaint are required; the project explains why it waits', async () => {
		wrap(<TicketCreateDialog open onOpenChange={() => {}} />);
		expect(screen.getByText(en.projects['ticket.projectHint'])).toBeTruthy();
		await userEvent.click(await enabledButton(en.projects['tickets.submit']));
		expect(await screen.findByText('3 field(s) need fixing')).toBeTruthy();
		expect(document.activeElement?.id).toBe('ticket-customer');
		cleanup();
	}, SLOW);
});

describe('BastForm (U-7e, F52)', () => {
	const filled = {
		bastDate: '2026-12-06',
		firstPartyCompany: 'PT A',
		firstPartyName: 'Ani',
		firstPartyTitle: 'Director',
		secondPartyCompany: 'PT B',
		secondPartyName: 'Budi',
		secondPartyTitle: 'Manager',
		contractNumber: null,
		workTitle: 'Access control',
		projectName: null,
		items: [{ description: 'Door reader', volume: '2', remarks: '' }],
		scope: [],
	};

	test('an empty work title is named without a browser tooltip and nothing is sent', async () => {
		let sent = 0;
		wrap(<BastForm initial={{ ...filled, workTitle: '' }} submitLabel='Issue BAST' busy={false} onCancel={() => {}} onSubmit={() => (sent += 1)} />);
		await userEvent.click(await enabledButton('Issue BAST'));
		expect(await screen.findByText(`${en.projects['bast.workTitle']} is required.`)).toBeTruthy();
		expect(document.activeElement?.id).toBe('bast-work');
		expect(sent).toBe(0);
		cleanup();
	}, SLOW);

	test('a complete form sends the payload; a server refusal is shown on the form', async () => {
		let sent: unknown = null;
		wrap(
			<BastForm
				initial={filled}
				submitLabel='Issue BAST'
				busy={false}
				formMessage='BAST already issued.'
				onCancel={() => {}}
				onSubmit={(input) => (sent = input)}
			/>,
		);
		expect(screen.getByText('BAST already issued.')).toBeTruthy();
		await userEvent.click(await enabledButton('Issue BAST'));
		await waitFor(() => expect(sent).toEqual({ ...filled, contractNumber: null, projectName: null, scope: [] }));
		cleanup();
	}, SLOW);
});

describe('AssetCategoryFormDialog (U-7e, F69)', () => {
	test('an empty save names code and name and keeps a refusal on the dialog', async () => {
		let saved = 0;
		wrap(
			<AssetCategoryFormDialog category={null} submitting={false} formMessage='Code already used.' onClose={() => {}} onSave={() => (saved += 1)} />,
		);
		expect(screen.getByText('Code already used.')).toBeTruthy();
		await userEvent.click(await enabledButton('Save'));
		expect(await screen.findByText('2 field(s) need fixing')).toBeTruthy();
		expect(document.activeElement?.id).toBe('category-name');
		expect(saved).toBe(0);
		cleanup();
	}, SLOW);
});

describe('BorrowingForm (U-7e, F68)', () => {
	test('has a Cancel; an empty save names borrower, due date and units', async () => {
		let cancelled = 0;
		wrap(<BorrowingForm onCancel={() => (cancelled += 1)} />);
		await userEvent.click(await enabledButton(en.assets['borrowingForm.create']));
		expect(await screen.findByText('3 field(s) need fixing')).toBeTruthy();
		expect(screen.getAllByText(`Add at least one ${en.assets['borrowingForm.unit']}.`).length).toBeGreaterThan(0);
		await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(cancelled).toBe(1);
		cleanup();
	}, SLOW);
});

describe('NumberingDialog (U-7g, F103)', () => {
	const setting = {
		codeType: 'quotation',
		pattern: '',
		resetPolicy: 'yearly',
		nextNumber: '',
		maxLength: 30,
	} as unknown as Parameters<typeof NumberingDialog>[0]['setting'];
	const section = { schema: 'sale' } as unknown as Parameters<typeof NumberingDialog>[0]['section'];

	test('an empty pattern is named; the part buttons fill the pattern', async () => {
		let saved = 0;
		wrap(<NumberingDialog section={section} setting={setting} submitting={false} onClose={() => {}} onSave={() => (saved += 1)} />);
		await userEvent.click(await enabledButton('Save'));
		expect(await screen.findByText(`${en.settings['numbering.pattern']} is required.`)).toBeTruthy();
		expect(saved).toBe(0);
		await userEvent.click(screen.getByRole('button', { name: en.settings['numbering.token.seq'] }));
		expect((document.getElementById('numbering-pattern') as HTMLInputElement).value).toBe('{SEQ:4}');
		cleanup();
	}, SLOW);
});

describe('ReasonDialog label (U-7e, F50)', () => {
	test('uses the caller label in the field and its error', async () => {
		wrap(<ReasonDialog id='r' title='Cancel project' label='Cancellation reason' confirmLabel='Cancel project' onClose={() => {}} onConfirm={async () => {}} />);
		await userEvent.click(await enabledButton('Cancel project'));
		expect(await screen.findByText('Cancellation reason is required.')).toBeTruthy();
		cleanup();
	}, SLOW);
});
