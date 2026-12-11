import type {
	TApiPaginatedResponse,
	TApiResponse,
} from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { organizationHeaders } from './organization-store';
import { fetchOrNetworkError } from '@/lib/network-error';

/**
 * API client for the three catalogs (ADR-0036, BE-9-1): product models
 * (`/products`), component models (`/inventory/components`) and materials
 * (`/inventory/materials`).
 *
 * @remarks
 * The screens still think in one "item" with a kind, so this client keeps
 * that shape ({@link TProduct}): it routes each call to the catalog of the
 * kind and fills the kind flags client-side (`productKind`, `isSerialized`,
 * `isStockTracked`). Products and components are tracked as units
 * ({@link TProductSerial}); materials as quantities. A call without a kind
 * (document pickers) reads the three catalogs and merges them.
 *
 * Tenant scope comes from the `x-organization-id` header the backend prefers
 * over the session value. `product:*` permissions gate every call
 * server-side; the UI only hides controls it knows will fail.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Catalog kinds (ADR-0036): one catalog each. */
export const PRODUCT_KINDS = ['product', 'component', 'material'] as const;
export type TProductKind = (typeof PRODUCT_KINDS)[number];

/** Base path of the catalog of a kind (also the gallery base of products and components). */
export function catalogPath(kind: TProductKind): string {
	return kind === 'product' ? '/products' : kind === 'component' ? '/inventory/components' : '/inventory/materials';
}

/** Fixed unit list (ADR-0011); mirrors `ITEM_UNITS` in the backend schema. */
export const ITEM_UNIT_LABELS = [
	'pcs',
	'unit',
	'set',
	'paket',
	'titik',
	'm',
	'roll',
	'kg',
	'jam',
	'bulan',
	'tahun',
	'lic',
	'lot',
	'pulau',
] as const;
export type TItemUnitLabel = (typeof ITEM_UNIT_LABELS)[number];

/**
 * Unit statuses of products and components (DB-8-1). `in_stock` is "ready";
 * `installed` exists only for components (inside a product unit).
 */
export const SERIAL_STATUSES = [
	'in_stock',
	'sold',
	'issued',
	'lost',
	'damaged',
	'returned',
	'applied_warranty',
	'installed',
] as const;
export type TSerialStatus = (typeof SERIAL_STATUSES)[number];

/**
 * The unit statuses that keep a storage warehouse. Every other status
 * (sold, issued, returned, installed, ...) clears it on the move, so a
 * warehouse or bin filter can never match those units (ERP-0331).
 */
export const STORED_SERIAL_STATUSES: readonly TSerialStatus[] = ['in_stock', 'damaged'];

export function isStoredSerialStatus(status: string): boolean {
	return (STORED_SERIAL_STATUSES as readonly string[]).includes(status);
}

/** One catalog row as the screens read it; the kind flags are filled by this client. */
export type TProduct = {
	id: string;
	organizationId: string | null;
	/** Human reference from the numbering authority (`PRD-`, `CMP-`, `MAT-`); read-only. */
	code: string;
	sku: string;
	name: string;
	description: string | null;
	productKind: TProductKind;
	/** Category of the catalog (product categories for products; components and materials have their own). */
	productCategoryId: string | null;
	brand: string | null;
	specification: string | null;
	/** Short-lived URL of the cover photo (list and detail endpoints). */
	imageUrl?: string | null;
	/** Components and materials it is made of (product detail only). */
	components?: TProductComponent[];
	unitLabel: TItemUnitLabel;
	/** Inactive items are not offered for new documents. */
	isActive: boolean;
	/** Tracked as units: products and components (ADR-0036). */
	isSerialized: boolean;
	/** Always `true` since ADR-0036. */
	isStockTracked: boolean;
	/** Low-stock threshold of a material; `'0.000'` for the unit catalogs. */
	minStockQty: string;
	/** Units in stock (products, components) or quantity on hand (materials) over every warehouse. */
	unitsInStock?: number;
	/** B-30: standard customer warranty in months (sale without a project); null = none. */
	warrantyMonths?: number | null;
	barcode: string | null;
	sellingPrice: number;
	purchasePrice: number;
	currencyCode: string;
	createdBy: string | null;
	createdAt: string;
	updatedAt: string | null;
	deletedAt: string | null;
	/**
	 * Materials only, with `warehouseId` on the list request: quantity on
	 * hand in that warehouse, as a decimal string. Products and components
	 * have no per-warehouse column: a warehouse holds their units (BE-8-2).
	 */
	quantityOnHand?: string | null;
};

/** One line of a product's composition (`GET /products/:id/components`). */
export type TProductComponent = {
	id: string;
	/** The component model or material id. */
	componentId: string;
	code: string;
	name: string;
	productKind: TProductKind;
	unitLabel: string;
	/** `numeric(18,3)` as a decimal string. */
	quantity: string;
	sortOrder: number;
	/** The component was archived after it was listed. */
	isArchived: boolean;
};

/** One unit of a product or component model (`product.product_units` / `inventory.component_units`). */
export type TProductSerial = {
	id: string;
	serialNumber: string;
	status: TSerialStatus;
	storageWarehouseId: string | null;
	storageWarehouseName: string | null;
	binId: string | null;
	binName: string | null;
	acquiredOn: string | null;
	warrantyExpiresOn: string | null;
	notes: string | null;
	createdAt: string;
	updatedAt: string | null;
};

/** Fields the create form submits. `code` is server-allocated (ERP-0043). */
export type TProductCreateInput = {
	sku: string;
	name: string;
	productKind: TProductKind;
	description?: string | null;
	productCategoryId?: string | null;
	brand?: string | null;
	specification?: string | null;
	unitLabel: TItemUnitLabel;
	isActive: boolean;
	/** Materials only: low-stock threshold. */
	minStockQty?: number;
	warrantyMonths?: number | null;
	barcode?: string | null;
	sellingPrice: number;
	purchasePrice: number;
	currencyCode: string;
	/** Products and components: serial number of a first unit, stored in `storageWarehouseId`. */
	serialNumber?: string | null;
	storageWarehouseId?: string | null;
};

/** Fields the edit form submits. `sku`/`productKind` are immutable. */
export type TProductUpdateInput = Partial<
	Omit<TProductCreateInput, 'sku' | 'productKind' | 'serialNumber' | 'storageWarehouseId'>
>;

class ApiError extends Error {
	readonly status: number;
	constructor(message: string, status: number) {
		super(message);
		this.status = status;
	}
}

async function request<T>(
	path: string,
	init?: RequestInit,
): Promise<TApiResponse<T>> {
	const response = await fetchOrNetworkError(`${API_URL}${path}`, {
		credentials: 'include',
		headers: {
			...organizationHeaders(),
			...(init?.body != null ? { 'Content-Type': 'application/json' } : {}),
		},
		...init,
	});
	const envelope = (await response.json()) as TApiResponse<T>;
	if (!response.ok) {
		throw new ApiError(
			envelope.errors?.[0]?.message ?? envelope.message ?? 'Request failed',
			response.status,
		);
	}
	return envelope;
}

type TCatalogRow = Omit<TProduct, 'productKind' | 'isSerialized' | 'isStockTracked' | 'minStockQty' | 'productCategoryId'> & {
	productCategoryId?: string | null;
	categoryId?: string | null;
	minStockQty?: string;
	quantityTotal?: string;
	unitsInStock?: number;
	components?: TServerComponentLine[];
};

type TServerComponentLine = {
	id: string;
	itemType: 'component' | 'material';
	itemId: string;
	code: string;
	name: string;
	unitLabel: string;
	quantity: string;
	sortOrder: number;
	isArchived: boolean;
};

/** Gives a catalog row the item shape of the screens. */
function toItem(kind: TProductKind, row: TCatalogRow): TProduct {
	const { categoryId, quantityTotal, components, ...rest } = row;
	return {
		...rest,
		productKind: kind,
		productCategoryId: row.productCategoryId ?? categoryId ?? null,
		isSerialized: kind !== 'material',
		isStockTracked: true,
		minStockQty: row.minStockQty ?? '0.000',
		specification: row.specification ?? null,
		warrantyMonths: row.warrantyMonths ?? null,
		unitsInStock: row.unitsInStock ?? (quantityTotal !== undefined ? Number(quantityTotal) : undefined),
		components: components?.map(toComponentLine),
	};
}

function toComponentLine(line: TServerComponentLine): TProductComponent {
	return {
		id: line.id,
		componentId: line.itemId,
		code: line.code,
		name: line.name,
		productKind: line.itemType,
		unitLabel: line.unitLabel,
		quantity: line.quantity,
		sortOrder: line.sortOrder,
		isArchived: line.isArchived,
	};
}

/** The list parameters of the item screens. */
export type TProductListParams = {
	page?: number;
	limit?: number;
	/** The catalog; without it the three catalogs are read and merged (pickers). */
	productKind?: TProductKind;
	search?: string;
	productCategoryId?: string;
	/** Only items offered for new documents. */
	activeOnly?: boolean;
	/** Materials only: those with a balance in this warehouse. */
	warehouseId?: string;
	includeArchived?: boolean;
	/** Lifecycle on `is_active`; wins over `activeOnly`. */
	status?: 'all' | 'active' | 'inactive';
	/** Selling price range in IDR **minor units**, inclusive. */
	minPrice?: number;
	maxPrice?: number;
	/** Units in stock (or quantity on hand for materials) range, inclusive. */
	minStock?: number;
	maxStock?: number;
	sortBy?: 'name' | 'code' | 'price';
	sortDir?: 'asc' | 'desc';
};

async function listCatalog(kind: TProductKind, params: TProductListParams) {
	const search = new URLSearchParams();
	if (params.page) search.set('page', String(params.page));
	if (params.limit) search.set('limit', String(params.limit));
	if (params.search) search.set('search', params.search);
	if (params.productCategoryId) search.set(kind === 'product' ? 'productCategoryId' : 'categoryId', params.productCategoryId);
	if (params.activeOnly) search.set('activeOnly', 'true');
	if (params.warehouseId && kind === 'material') search.set('warehouseId', params.warehouseId);
	if (params.includeArchived) search.set('includeArchived', 'true');
	if (params.status) search.set('status', params.status);
	if (params.minPrice !== undefined) search.set('minPrice', String(params.minPrice));
	if (params.maxPrice !== undefined) search.set('maxPrice', String(params.maxPrice));
	if (params.minStock !== undefined) search.set('minStock', String(params.minStock));
	if (params.maxStock !== undefined) search.set('maxStock', String(params.maxStock));
	if (params.sortBy) search.set('sortBy', params.sortBy);
	if (params.sortDir) search.set('sortDir', params.sortDir);
	const query = search.toString();
	const envelope = (await request<TCatalogRow[]>(
		`${catalogPath(kind)}${query ? `?${query}` : ''}`,
	)) as TApiPaginatedResponse<TCatalogRow>;
	return { meta: envelope.pagination, data: envelope.data.map((row) => toItem(kind, row)) };
}

/** Fetches one page of one catalog, or the same page of every catalog merged when no kind is given. */
export async function listProducts(params: TProductListParams = {}) {
	if (params.productKind) return listCatalog(params.productKind, params);
	// A category belongs to one catalog: product categories filter products only.
	const kinds: TProductKind[] = params.productCategoryId ? ['product'] : [...PRODUCT_KINDS];
	const pages = await Promise.all(kinds.map((kind) => listCatalog(kind, params)));
	const data = pages.flatMap((page) => page.data).sort((a, b) => a.name.localeCompare(b.name));
	const total = pages.reduce((sum, page) => sum + (page.meta?.total ?? 0), 0);
	const limit = params.limit ?? 20;
	return {
		meta: { ...pages[0]!.meta, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
		data,
	};
}

/** The catalog an id belongs to, tried in catalog order (ids are uuids, unique across catalogs). */
async function findItem(itemId: string): Promise<TProduct> {
	for (const kind of PRODUCT_KINDS) {
		try {
			const envelope = await request<TCatalogRow>(`${catalogPath(kind)}/${itemId}`);
			return toItem(kind, envelope.data!);
		} catch (error) {
			if (!(error instanceof ApiError) || error.status !== 404) throw error;
		}
	}
	throw new ApiError('Item not found', 404);
}

/** Fetches one item of any catalog. */
export async function getProduct(productId: string) {
	return findItem(productId);
}

/** The body a catalog accepts (strict server schemas): only the fields of that catalog. */
function catalogBody(kind: TProductKind, input: TProductUpdateInput & Partial<TProductCreateInput>) {
	const { productKind: _kind, productCategoryId, minStockQty, warrantyMonths, specification, serialNumber, storageWarehouseId, ...common } = input;
	const firstUnit = serialNumber ? { serialNumber, storageWarehouseId: storageWarehouseId ?? undefined } : {};
	if (kind === 'product') return { ...common, productCategoryId, warrantyMonths, specification, ...firstUnit };
	// Component and material categories are their own lists (BE-9-3), sent as `categoryId`.
	const category = productCategoryId !== undefined ? { categoryId: productCategoryId } : {};
	if (kind === 'component') return { ...common, ...category, warrantyMonths, specification, ...firstUnit };
	return { ...common, ...category, ...(minStockQty !== undefined ? { minStockQty } : {}) };
}

/** Creates an item in the catalog of its kind (with a first unit when a serial number is sent). */
export async function createProduct(input: TProductCreateInput) {
	const envelope = await request<TCatalogRow>(catalogPath(input.productKind), {
		method: 'POST',
		body: JSON.stringify(catalogBody(input.productKind, input)),
	});
	return toItem(input.productKind, envelope.data!);
}

/** Updates an item's mutable fields; the kind is looked up when not given. */
export async function updateProduct(
	productId: string,
	input: TProductUpdateInput,
	kind?: TProductKind,
) {
	const itemKind = kind ?? (await findItem(productId)).productKind;
	const envelope = await request<TCatalogRow>(`${catalogPath(itemKind)}/${productId}`, {
		method: 'PATCH',
		body: JSON.stringify(catalogBody(itemKind, input)),
	});
	return toItem(itemKind, envelope.data!);
}

/** Replaces the whole composition of a product (components and materials). */
export async function saveProductComponents(
	productId: string,
	lines: { itemType: 'component' | 'material'; itemId: string; quantity: number }[],
) {
	const envelope = await request<TServerComponentLine[]>(`/products/${productId}/components`, {
		method: 'PUT',
		body: JSON.stringify({ lines }),
	});
	return (envelope.data ?? []).map(toComponentLine);
}

/** Archives an item (soft delete); the kind is looked up when not given. */
export async function archiveProduct(productId: string, kind?: TProductKind) {
	const itemKind = kind ?? (await findItem(productId)).productKind;
	await request(`${catalogPath(itemKind)}/${productId}`, { method: 'DELETE' });
}

/** Fetches one page of the units of a product or component model. */
export async function listProductSerials(
	productId: string,
	params?: { limit?: number; kind?: TProductKind },
) {
	const kind = params?.kind ?? (await findItem(productId)).productKind;
	if (kind === 'material') return [];
	const search = new URLSearchParams();
	search.set('limit', String(params?.limit ?? 100));
	const envelope = (await request<TProductSerial[]>(
		`${catalogPath(kind)}/${productId}/units?${search.toString()}`,
	)) as TApiPaginatedResponse<TProductSerial>;
	return envelope.data;
}

/** Adds a unit `in_stock` in a warehouse (BE-9-1). */
export async function registerSerial(
	productId: string,
	input: {
		serialNumber: string;
		storageWarehouseId: string;
		binId?: string | null;
		notes?: string | null;
		acquiredOn?: string | null;
	},
	kind: TProductKind = 'product',
) {
	const envelope = await request<TProductSerial>(
		`${catalogPath(kind)}/${productId}/units`,
		{
			method: 'POST',
			body: JSON.stringify(input),
		},
	);
	return envelope.data;
}

// Reusable query options.
export const productsQueryOptions = (params: TProductListParams) =>
	queryOptions({
		queryKey: ['inventory', 'products', params] as const,
		// 24 is the list page size: a 3-column card grid with 8 rows.
		queryFn: () => listProducts({ ...params, limit: params.limit ?? 24 }),
	});

export function productQueryOptions(productId: string) {
	return queryOptions({
		queryKey: ['inventory', 'products', productId] as const,
		queryFn: () => getProduct(productId),
		retry: false,
	});
}

export function productSerialsQueryOptions(productId: string, kind?: TProductKind) {
	return queryOptions({
		queryKey: ['inventory', 'products', productId, 'serials'] as const,
		queryFn: () => listProductSerials(productId, { kind }),
	});
}

/** Slider bounds of the list filters: highest selling price (minor units) and highest stock. */
export type TProductRanges = { maxSellingPrice: number; maxStock: number };

/** Fetches the filter slider bounds for one catalog (or the highest over every catalog). */
export const productRangesQueryOptions = (productKind?: TProductKind) =>
	queryOptions({
		queryKey: ['inventory', 'products', 'ranges', productKind ?? 'all'] as const,
		queryFn: async () => {
			const kinds = productKind ? [productKind] : [...PRODUCT_KINDS];
			const ranges = await Promise.all(
				kinds.map(async (kind) => (await request<TProductRanges>(`${catalogPath(kind)}/ranges`)).data ?? { maxSellingPrice: 0, maxStock: 0 }),
			);
			return {
				maxSellingPrice: Math.max(0, ...ranges.map((range) => range.maxSellingPrice)),
				maxStock: Math.max(0, ...ranges.map((range) => range.maxStock)),
			};
		},
	});
