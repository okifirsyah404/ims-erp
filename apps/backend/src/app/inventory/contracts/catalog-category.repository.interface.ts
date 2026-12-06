import type { TComponentCategorySelect } from '@drizzle/schemas/inventory.schema';
import type { TPaginationResult } from '@ims-erp/common';
import type {
	TCatalogCategoryCreateInput,
	TCatalogCategoryListQuery,
	TCatalogCategoryUpdateInput,
} from './catalog-category.contract';

/**
 * A category row; `inventory.component_categories` and
 * `inventory.material_categories` have the same columns (DB-8-3).
 */
export type TCatalogCategory = TComponentCategorySelect;

/** Persistence port of one catalog's category table (BE-9-3); reads skip archived rows. */
export interface ICatalogCategoryRepository {
	paginate(query: TCatalogCategoryListQuery): Promise<TPaginationResult<TCatalogCategory>>;
	findById(id: string): Promise<TCatalogCategory | null>;
	/** Live category with this name, case-insensitive. */
	findByName(name: string): Promise<TCatalogCategory | null>;
	create(data: TCatalogCategoryCreateInput): Promise<TCatalogCategory>;
	update(id: string, data: TCatalogCategoryUpdateInput): Promise<TCatalogCategory | null>;
	/** Soft-deletes the category. */
	archive(id: string): Promise<TCatalogCategory | null>;
	/** Live catalog items (components or materials) of the category. */
	countLiveItems(id: string): Promise<number>;
}
