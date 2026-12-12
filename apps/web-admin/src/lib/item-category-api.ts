import type { TApiResponse, WebsiteCategoryIcon } from '@ims-erp/common';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import type { TProductKind } from '@/lib/inventory-api';
import { removeDocumentImage, uploadDocumentImage } from '@/lib/document-image-api';
import { fetchOrNetworkError } from '@/lib/network-error';

/**
 * API client for **product** categories (`/product-categories`,
 * ADR-0011).
 *
 * @remarks
 * One level, company-wide. Reading needs `product:read`; managing needs
 * `product:create|update|archive`. The slug matches the public website's
 * category and cannot change after creation. Not to be confused with the
 * backend's `/inventory/item-categories`, which are *asset* categories
 * (depreciation rules) and belong to `asset-api.ts`.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export type TItemCategory = {
	id: string;
	slug: string;
	name: string;
	shortName: string | null;
	sortOrder: number;
	description: string | null;
	isActive: boolean;
	/** ERP-0333 (WP-3): icon of the website category card; null = default icon. */
	icon?: WebsiteCategoryIcon | null;
	/** Short-lived URL of the website category image; null = none. */
	imageUrl?: string | null;
};

export type TItemCategoryInput = {
	slug: string;
	name: string;
	shortName: string | null;
	sortOrder: number;
	description: string | null;
	isActive: boolean;
	icon: WebsiteCategoryIcon | null;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetchOrNetworkError(`${API_URL}${path}`, {
		credentials: 'include',
		headers: {
			// Server error messages come back in the UI language.
			'Accept-Language': currentLanguage(),
			...(init?.body != null ? { 'Content-Type': 'application/json' } : {}),
		},
		...init,
	});
	const envelope = (await response.json()) as TApiResponse<T>;
	if (!response.ok) {
		throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? 'Request failed');
	}
	return envelope.data as T;
}

/** Categories for pickers (active only) or management (all live ones). */
export function itemCategoriesQueryOptions(includeInactive = false) {
	return queryOptions({
		queryKey: ['inventory', 'item-categories', { includeInactive }] as const,
		queryFn: () =>
			request<TItemCategory[]>(`/product-categories${includeInactive ? '?includeInactive=true' : ''}`),
	});
}

/** A component or material category (BE-9-3): like a product category, without slug. */
export type TCatalogCategory = Omit<TItemCategory, 'slug'>;

/**
 * Categories of one catalog (BE-9-3): products read `/product-categories`,
 * components and materials their own `/inventory/{kind}-categories` list.
 * Every live category is returned (inactive included); pickers filter.
 *
 * @remarks
 * The inventory lists are paginated; one page of 100 covers a category list.
 */
export function catalogCategoriesQueryOptions(kind: TProductKind) {
	return queryOptions({
		queryKey: ['inventory', 'catalog-categories', kind] as const,
		queryFn: (): Promise<TCatalogCategory[]> =>
			kind === 'product'
				? request<TItemCategory[]>('/product-categories?includeInactive=true')
				: request<TCatalogCategory[]>(`/inventory/${kind}-categories?limit=100`),
	});
}

/** Category names by id of one catalog (inactive ones included, for existing items). */
export function useItemCategoryNames(kind: TProductKind = 'product'): ReadonlyMap<string, string> {
	const { data } = useQuery(catalogCategoriesQueryOptions(kind));
	return new Map((data ?? []).map((category) => [category.id, category.name]));
}

export function createItemCategory(input: TItemCategoryInput) {
	return request<TItemCategory>('/product-categories', {
		method: 'POST',
		body: JSON.stringify(input),
	});
}

export function updateItemCategory(id: string, input: Omit<TItemCategoryInput, 'slug'>) {
	return request<TItemCategory>(`/product-categories/${id}`, {
		method: 'PATCH',
		body: JSON.stringify(input),
	});
}

/** ERP-0333 (WP-3): replaces the image of the website category card. */
export const uploadItemCategoryImage = (id: string, file: File) =>
	uploadDocumentImage<TItemCategory>(`/product-categories/${id}/image`, file);
export const removeItemCategoryImage = (id: string) =>
	removeDocumentImage<TItemCategory>(`/product-categories/${id}/image`);

export function archiveItemCategory(id: string) {
	return request<TItemCategory>(`/product-categories/${id}`, { method: 'DELETE' });
}
