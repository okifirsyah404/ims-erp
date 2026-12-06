import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import type { TProductModelInsert, TProductModelSelect } from '@drizzle/schemas/product.schema';

/**
 * One product list row (ADR-0036: a row of `product.product_models`).
 *
 * @remarks
 * `unitsInStock` counts the model's units `in_stock` over every warehouse
 * (BE-9-1: a catalog item has no warehouse). With the `warehouseId` filter the
 * row also carries `quantityOnHand`, the units `in_stock` in that warehouse as
 * a decimal string; without it the field is `null`.
 */
export type TProductListRow = TProductModelSelect & {
	unitsInStock: number;
	quantityOnHand?: string | null;
	/** Presigned cover URL, decorated by the controller (`ProductImageService.withImageUrl`). */
	imageUrl?: string | null;
};

/** Pagination + filters for the product list endpoint. */
export type TProductPaginationRequest = {
	page: number;
	limit: number;
	/** Case-insensitive partial match on `sku`, `name` or `brand`. */
	search?: string;
	productCategoryId?: string;
	/** Only products offered for new documents (`is_active`). */
	activeOnly?: boolean;
	/** Only models with a unit `in_stock` in this warehouse. */
	warehouseId?: string;
	includeArchived?: boolean;
	/** Lifecycle filter on `is_active`; wins over `activeOnly`. */
	status?: 'all' | 'active' | 'inactive';
	/** Selling price range in IDR minor units, inclusive. */
	minPrice?: number;
	maxPrice?: number;
	/** Units in stock range over every warehouse, inclusive. */
	minStock?: number;
	maxStock?: number;
	sortBy?: 'name' | 'code' | 'price';
	sortDir?: 'asc' | 'desc';
};

/** Slider bounds for the list filters. */
export type TProductRanges = {
	/** Highest selling price among the live products, IDR minor units. */
	maxSellingPrice: number;
	/** Highest number of units in stock of one live product. */
	maxStock: number;
};

/** Fields a client may set when creating a product model; `code` comes from the numbering authority. */
export type TProductCreateData = Omit<TProductModelInsert, 'id' | 'code' | 'createdAt' | 'updatedAt' | 'deletedAt'> & {
	createdAt?: Date;
};

/** Fields a client may change; `code` and `sku` are immutable. */
export type TProductUpdateData = Partial<Omit<TProductModelInsert, 'id' | 'code' | 'sku' | 'createdAt' | 'updatedAt'>>;

/**
 * Product model persistence contract (`product.product_models`).
 *
 * @remarks
 * Reads exclude soft-deleted rows unless stated. `organizationId === null`
 * selects global rows, never "every organization".
 */
export interface IProductRepository {
	paginate(request: TProductPaginationRequest): Promise<TPaginationResult<TProductListRow>>;
	ranges(): Promise<TProductRanges>;
	findById(id: string): Promise<TProductModelSelect | null>;
	findActiveByIds(ids: string[]): Promise<TProductModelSelect[]>;
	findBySku(organizationId: string | null, sku: string): Promise<TProductModelSelect | null>;
	/** `tx` joins the caller's transaction (number allocation, first unit). */
	create(data: TProductCreateData, code: string, tx?: TTx): Promise<TProductModelSelect>;
	update(id: string, data: TProductUpdateData): Promise<TProductModelSelect | null>;
	archive(id: string): Promise<TProductModelSelect | null>;
	/** Every row for the ids, archived included (historical labels). */
	findByIds(ids: string[]): Promise<TProductModelSelect[]>;
	/** Live models whose SKU or name matches the fragment. */
	searchByNameOrSku(search: string): Promise<Array<{ id: string }>>;
	listListed(): Promise<TProductModelSelect[]>;
	listPublished(): Promise<TProductModelSelect[]>;
	findBySlug(slug: string): Promise<TProductModelSelect | null>;
	findPublishedBySlug(slug: string): Promise<TProductModelSelect | null>;
}
