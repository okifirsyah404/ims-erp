import { z } from 'zod';

/**
 * Catalog item references on document lines (ADR-0036, BE-9-1).
 *
 * @remarks
 * A document line names its catalog item with the pair `itemType` + `itemId`:
 * a product model (`product.product_models`), a component model
 * (`inventory.component_models`) or a material (`inventory.materials`). The
 * three catalogs kept the ids of the old `product.products` rows, so one id
 * resolves through `ExportedProductService.productsById` whatever its
 * catalog; the snapshot's `productKind` names the catalog and must equal the
 * requested `itemType`.
 */
export const CATALOG_ITEM_TYPES = ['product', 'component', 'material'] as const;
export type CatalogItemType = (typeof CATALOG_ITEM_TYPES)[number];

export const catalogItemTypeSchema = z
	.enum(CATALOG_ITEM_TYPES)
	.describe('Catalog of `itemId`: `product` (product model), `component` (component model) or `material`');

/** A catalog item reference of a document line. */
export type TCatalogItemRef = { itemType: CatalogItemType; itemId: string };

/** The catalog snapshot fields the document modules check. */
type TCatalogSnapshot = { id: string; productKind: string; isActive: boolean };

/**
 * The live, active catalog items among `refs`, keyed by item id.
 *
 * @remarks
 * A reference whose item is missing, archived, inactive or of another catalog
 * than its `itemType` is left out; the caller answers with its own
 * "item unavailable" error for the line.
 */
export async function activeCatalogItems<T extends TCatalogSnapshot>(
	lookup: (ids: string[]) => Promise<Map<string, T>>,
	refs: readonly TCatalogItemRef[],
): Promise<Map<string, T>> {
	if (refs.length === 0) return new Map();
	const found = await lookup([...new Set(refs.map((ref) => ref.itemId))]);
	const wanted = new Map(refs.map((ref) => [ref.itemId, ref.itemType]));
	return new Map(
		[...found].filter(([id, item]) => item.isActive && wanted.get(id) === item.productKind),
	);
}

/** The line columns naming a catalog item; `product_id` mirrors `item_id` until it is dropped. */
export function catalogColumns(item: { id: string; productKind: string } | null): {
	productId: string | null;
	itemType: CatalogItemType | null;
	itemId: string | null;
} {
	if (!item) return { productId: null, itemType: null, itemId: null };
	return { productId: item.id, itemType: item.productKind as CatalogItemType, itemId: item.id };
}
