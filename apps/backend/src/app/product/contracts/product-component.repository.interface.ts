import type { TProductComponentSelect } from '@drizzle/schemas/product.schema';
import type { TCompositionItemType } from './product.contract';

/** One line of a product's composition, decorated with its catalog item (BE-9-1). */
export type TProductComponentRow = {
	id: string;
	itemType: TCompositionItemType;
	itemId: string;
	/** Code of the item (`CMP-…` / `MAT-…`). */
	code: string;
	sku: string;
	name: string;
	categoryId: string | null;
	categoryName: string | null;
	brand: string | null;
	unitLabel: string;
	/** `numeric(18,3)` as a decimal string. */
	quantity: string;
	/** Component: units in stock; material: quantity on hand (decimal string). */
	onHand: string;
	sortOrder: number;
	/** The item was archived after it was listed. */
	isArchived: boolean;
};

/** A line the client sends; the position in the list is the sort order. */
export type TProductComponentLine = { itemType: TCompositionItemType; itemId: string; quantity: number };

/**
 * Persistence contract of `product.product_components`.
 *
 * @remarks
 * Own-module table; the item is a logical reference into the inventory
 * catalogs, checked by the service through the inventory port.
 */
export interface IProductComponentRepository {
	/** Live lines of a model, in list order. */
	list(productModelId: string): Promise<TProductComponentSelect[]>;
	/** One live line of the model. */
	findRow(productModelId: string, rowId: string): Promise<TProductComponentSelect | null>;
	/** Appends one line after the last. */
	add(productModelId: string, line: TProductComponentLine): Promise<TProductComponentSelect>;
	/** Changes the quantity of a live line. */
	updateQuantity(rowId: string, quantity: number): Promise<void>;
	/** Soft-deletes a live line. */
	remove(rowId: string): Promise<void>;
	/** Soft-deletes the live lines and inserts `lines` in one transaction. */
	replace(productModelId: string, lines: TProductComponentLine[]): Promise<void>;
}
