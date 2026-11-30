/**
 * Tax type list (M10-1): the kind column shows the server vocabulary with its
 * translated label, a locked row carries the lock marker, and the row actions
 * menu (with Edit) is offered to a user who may update.
 */
import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from 'i18next';
import { renderToString } from 'react-dom/server';
import { initReactI18next } from 'react-i18next';
import { en } from '@ims-erp/locales/en';
import * as usePermissionModule from '@/lib/use-permission';
import * as confirmDialogModule from '@/components/confirm-dialog';
import { taxTypesQueryOptions, type TTaxType } from '@/lib/tax-api';

mock.module('@/lib/use-permission', () => ({
	...usePermissionModule,
	usePermission: () => true,
}));

mock.module('@/components/confirm-dialog', () => ({
	...confirmDialogModule,
	useConfirm: () => async () => true,
}));

const { TaxTypeList } = await import('@/components/tax/tax-type-list');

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
	mock.module('@/lib/use-permission', () => usePermissionModule);
	mock.module('@/components/confirm-dialog', () => confirmDialogModule);
});

function row(overrides: Partial<TTaxType>): TTaxType {
	return {
		id: 'tt-1',
		organizationId: 'org-1',
		code: 'PPH23-UAT',
		name: 'PPh 23',
		taxType: 'pph',
		rate: '2.0000',
		baseType: 'gross',
		isInclusive: false,
		effectiveFrom: '2999-01-01',
		effectiveTo: null,
		isActive: true,
		inUse: false,
		...overrides,
	};
}

function render(rows: TTaxType[]): string {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	client.setQueryData(taxTypesQueryOptions({ page: 1, limit: 20 }).queryKey, {
		rows,
		pagination: { page: 1, limit: 20, total: rows.length, totalPages: 1 },
	});
	return renderToString(
		<QueryClientProvider client={client}>
			<TaxTypeList />
		</QueryClientProvider>,
	);
}

describe('TaxTypeList (M10-1)', () => {
	test('labels each kind from the server vocabulary and shows the actions menu', () => {
		const html = render([
			row({}),
			row({ id: 'tt-2', code: 'PPN', taxType: 'ppn_output', rate: '11.0000', inUse: true }),
		]);
		expect(html).toContain('Kind');
		expect(html).toContain('Income tax (PPh)');
		expect(html).toContain('Output VAT');
		expect(html).not.toContain('>vat<');
		expect(html).toContain('Rate row actions');
	});

	test('marks only the locked row and explains the marker in the legend', () => {
		const html = render([row({}), row({ id: 'tt-2', code: 'PPN', inUse: true })]);
		const marker = 'Locked: in force or in use';
		// One locked row: its tooltip title and its screen-reader text.
		expect(html.split(marker).length - 1).toBe(2);
		expect(html).toContain('Locked rate: in force or in use.');
	});

	test('an empty list explains itself and offers the first rate row', () => {
		const html = render([]);
		expect(html).toContain('No tax rate rows yet. Add the first rate row to start.');
		expect(html).toContain('New rate row');
	});
});
