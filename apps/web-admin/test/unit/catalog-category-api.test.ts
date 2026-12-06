import { afterEach, describe, expect, mock, test } from 'bun:test';

// The clients read the UI language for `Accept-Language`; no i18n bootstrap needed.
mock.module('@/i18n', () => ({ currentLanguage: () => 'en' }));

const { catalogCategoriesQueryOptions } = await import('../../src/lib/item-category-api');
const { createProduct, updateProduct } = await import('../../src/lib/inventory-api');

const realFetch = globalThis.fetch;
const calls: Array<{ url: string; method: string; body: Record<string, unknown> | null }> = [];

function answer(data: unknown) {
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		calls.push({
			url: String(url),
			method: init?.method ?? 'GET',
			body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null,
		});
		return new Response(JSON.stringify({ data }), { status: 200 });
	}) as typeof fetch;
}

afterEach(() => {
	globalThis.fetch = realFetch;
	calls.length = 0;
});

const row = { id: 'i1', code: 'X', sku: 'X', name: 'X', categoryId: 'c1', sellingPrice: 0, purchasePrice: 0 };

describe('catalog categories per kind (BE-9-3)', () => {
	test('products read /product-categories; components and materials their own list', async () => {
		answer([]);
		for (const kind of ['product', 'component', 'material'] as const) {
			await catalogCategoriesQueryOptions(kind).queryFn!({} as never);
		}
		expect(calls.map((call) => new URL(call.url).pathname)).toEqual([
			'/product-categories',
			'/inventory/component-categories',
			'/inventory/material-categories',
		]);
	});

	test('component and material writes send categoryId; products keep productCategoryId', async () => {
		answer(row);
		const base = { sku: 'X', name: 'X', unitLabel: 'pcs', currencyCode: 'IDR', productCategoryId: 'c1' } as never as Record<string, unknown>;
		await createProduct({ ...base, productKind: 'component' } as never);
		await createProduct({ ...base, productKind: 'material' } as never);
		await createProduct({ ...base, productKind: 'product' } as never);
		await updateProduct('i1', { productCategoryId: null } as never, 'material');
		expect(calls.map((call) => [call.body?.categoryId, call.body?.productCategoryId])).toEqual([
			['c1', undefined],
			['c1', undefined],
			[undefined, 'c1'],
			[null, undefined],
		]);
	});
});
