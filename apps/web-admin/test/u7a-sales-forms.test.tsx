/**
 * U-7a (F13/F14): the sales return form follows the P7-6 pattern. Saving an
 * empty form keeps the button enabled, lists the problems at the top and
 * shows each under its field; a chosen delivery note without lines asks for
 * one; a complete form hands the unchanged payload to `onSubmit`, and a
 * refused save keeps the server message on the form.
 *
 * `useNavigate` is replaced (the form calls it at the top) and restored after
 * the file, like the module mocks in `bills-table.test.tsx`.
 */
import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';
import * as routerModule from '@tanstack/react-router';

mock.module('@tanstack/react-router', () => ({
	...routerModule,
	useNavigate: () => () => Promise.resolve(),
}));

const { cleanup, configure, render, screen, waitFor } = await import('@testing-library/react');
const { default: userEvent } = await import('@testing-library/user-event');
const { default: i18next } = await import('i18next');
const { I18nextProvider, initReactI18next } = await import('react-i18next');
const { en } = await import('@ims-erp/locales/en');
const { SalesReturnForm } = await import('@/components/sales/sales-return-form');

configure({ asyncUtilTimeout: 10_000 });
const SLOW = 30_000;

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
	mock.module('@tanstack/react-router', () => routerModule);
});

const DELIVERY = {
	id: 'dn-1',
	code: 'SJ-0001',
	deliveryDate: '2026-12-01',
	orderId: 'so-1',
	orderCode: 'SO-0001',
	customerName: 'PT Maju',
	warehouseId: 'wh-1',
	items: [
		{
			id: 'dni-1',
			productId: 'p-1',
			sku: 'RDR-01',
			name: 'Card reader',
			unit: 'pcs',
			quantity: '5.000',
			returnableQuantity: '5.000',
			serialNumbers: [],
			isSerialized: false,
		},
	],
};

/** The P7-6 error summary (field errors carry role=alert too). */
const summaryText = () => document.querySelector('[data-slot=form-error-summary]')?.textContent ?? '';

function renderForm(onSubmit: (input: unknown) => Promise<void>, initialDeliveryId?: string) {
	render(
		<I18nextProvider i18n={i18n}>
			<SalesReturnForm receipts={[DELIVERY]} initialDeliveryId={initialDeliveryId} onSubmit={onSubmit} onCancel={() => {}} />
		</I18nextProvider>,
	);
}

describe('SalesReturnForm (U-7a)', () => {
	test(
		'empty save: button stays enabled, summary and per-field messages, nothing sent',
		async () => {
			cleanup();
			const sent: unknown[] = [];
			renderForm(async (input) => void sent.push(input));
			const save = screen.getByRole('button', { name: 'Save draft' });
			expect(save.hasAttribute('disabled')).toBe(false);
			expect(screen.getByText('Pick a delivery note first: the items that can come back appear after that.')).toBeTruthy();
			await userEvent.click(save);
			await waitFor(() => expect(summaryText()).toContain('2 field(s) need fixing'));
			expect(screen.getAllByText('Delivery note no. is required.').length).toBeGreaterThan(0);
			expect(screen.getAllByText('Reason is required.').length).toBeGreaterThan(0);
			expect(sent).toHaveLength(0);
		},
		SLOW,
	);

	test(
		'a chosen delivery note without lines asks for one; a complete form sends the payload',
		async () => {
			cleanup();
			const sent: unknown[] = [];
			renderForm(async (input) => void sent.push(input), 'dn-1');
			await userEvent.type(screen.getByLabelText(/^Reason/), 'Defective');
			await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
			await waitFor(() => expect(screen.getByText('Fill in at least one item that comes back.')).toBeTruthy());
			expect(sent).toHaveLength(0);

			await userEvent.type(screen.getByLabelText('Quantity returned'), '2');
			await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
			await waitFor(() => expect(sent).toHaveLength(1));
			expect(sent[0]).toMatchObject({
				deliveryNoteId: 'dn-1',
				reason: 'Defective',
				notes: null,
				lines: [{ deliveryNoteItemId: 'dni-1', quantity: '2', serialNumbers: null }],
			});
		},
		SLOW,
	);

	test(
		'a refused save keeps the server message on the form',
		async () => {
			cleanup();
			renderForm(async () => {
				throw new Error('Quantity exceeds what was delivered');
			}, 'dn-1');
			await userEvent.type(screen.getByLabelText(/^Reason/), 'Defective');
			await userEvent.type(screen.getByLabelText('Quantity returned'), '1');
			await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
			await waitFor(() => expect(summaryText()).toContain('Quantity exceeds what was delivered'));
		},
		SLOW,
	);
});
