import type { TProductComponentSelect } from '@drizzle/schemas/product.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { inject, injectable } from 'tsyringe';
import {
	PRODUCT_COMPONENT_REPOSITORY_TOKEN,
	PRODUCT_INVENTORY_PORT_TOKEN,
	PRODUCT_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TProductInventoryPort } from '../contracts/product-counts.port';
import type {
	IProductComponentRepository,
	TProductComponentLine,
	TProductComponentRow,
} from '../contracts/product-component.repository.interface';
import type { TCompositionListQuery } from '../contracts/product.contract';
import type { IProductRepository } from '../contracts/product.repository.interface';
import {
	ProductComponentInvalidError,
	ProductCompositionDuplicateError,
	ProductCompositionLineNotFoundError,
	ProductNotFoundError,
} from '../errors/product.errors';

/**
 * Composition (bill of materials) of a product model: the components and
 * materials it is made of, with the quantity needed per unit (BE-9-1).
 *
 * @remarks
 * Informational only: nothing here moves stock or derives a cost. Lines are
 * `item_type` + `item_id` into the inventory catalogs, checked through the
 * inventory port (alive, right catalog, global or of the model's organization).
 */
@injectable()
export class ProductComponentService {
	constructor(
		@inject(PRODUCT_REPOSITORY_TOKEN)
		private readonly products: Pick<IProductRepository, 'findById'>,
		@inject(PRODUCT_COMPONENT_REPOSITORY_TOKEN)
		private readonly components: IProductComponentRepository,
		@inject(PRODUCT_INVENTORY_PORT_TOKEN)
		private readonly inventory: Pick<TProductInventoryPort, 'catalogItemsByIds'>,
	) {}

	private async model(productModelId: string) {
		const model = await this.products.findById(productModelId);
		if (!model) throw new ProductNotFoundError();
		return model;
	}

	/** The whole composition in saved order (the detail and the edit form). */
	async list(productModelId: string): Promise<TProductComponentRow[]> {
		await this.model(productModelId);
		return this.decorate(await this.components.list(productModelId));
	}

	/** One filtered, sorted page of the composition (`GET /products/:id/components`). */
	async paginate(productModelId: string, query: TCompositionListQuery): Promise<TPaginationResult<TProductComponentRow>> {
		const all = await this.list(productModelId);
		const search = query.search?.toLowerCase();
		const brand = query.brand?.toLowerCase();
		const filtered = all.filter(
			(row) =>
				(!query.itemType || row.itemType === query.itemType) &&
				(!query.categoryId || row.categoryId === query.categoryId) &&
				(!brand || row.brand?.toLowerCase() === brand) &&
				(!search || row.name.toLowerCase().includes(search) || row.sku.toLowerCase().includes(search)),
		);
		const direction = query.sortDir === 'desc' ? -1 : 1;
		const key = query.sortBy ?? 'position';
		const sorted = [...filtered].sort((a, b) => {
			const order =
				key === 'name'
					? a.name.localeCompare(b.name)
					: key === 'sku'
						? a.sku.localeCompare(b.sku)
						: key === 'quantity'
							? Number(a.quantity) - Number(b.quantity)
							: a.sortOrder - b.sortOrder;
			return order * direction;
		});
		const start = (query.page - 1) * query.limit;
		return paginationResult(query, sorted.length, sorted.slice(start, start + query.limit));
	}

	/**
	 * Adds one line (`POST /products/:id/components`).
	 *
	 * @throws {ProductCompositionDuplicateError} When the item is already listed
	 * @throws {ProductComponentInvalidError} When the item is missing, archived, the wrong catalog or invisible
	 */
	async add(productModelId: string, line: TProductComponentLine): Promise<TProductComponentRow> {
		const model = await this.model(productModelId);
		const current = await this.components.list(productModelId);
		if (current.some((row) => row.itemType === line.itemType && row.itemId === line.itemId)) {
			throw new ProductCompositionDuplicateError();
		}
		await this.assertUsable(model.organizationId, [line]);
		const row = await this.components.add(productModelId, line);
		const [decorated] = await this.decorate([row]);
		return decorated;
	}

	/** Changes the quantity of one line. */
	async updateQuantity(productModelId: string, rowId: string, quantity: number): Promise<TProductComponentRow> {
		await this.model(productModelId);
		const row = await this.components.findRow(productModelId, rowId);
		if (!row) throw new ProductCompositionLineNotFoundError();
		await this.components.updateQuantity(rowId, quantity);
		const [decorated] = await this.decorate([{ ...row, quantity: quantity.toFixed(3) }]);
		return decorated;
	}

	/** Soft-deletes one line. */
	async remove(productModelId: string, rowId: string): Promise<void> {
		await this.model(productModelId);
		if (!(await this.components.findRow(productModelId, rowId))) throw new ProductCompositionLineNotFoundError();
		await this.components.remove(rowId);
	}

	/**
	 * Replaces the whole list (the create dialog saves once).
	 *
	 * @throws {ProductNotFoundError} When the model is absent or archived
	 * @throws {ProductComponentInvalidError} When a line is missing, archived, the wrong catalog or invisible
	 */
	async replace(productModelId: string, lines: TProductComponentLine[]): Promise<TProductComponentRow[]> {
		const model = await this.model(productModelId);
		await this.assertUsable(model.organizationId, lines);
		await this.components.replace(productModelId, lines);
		return this.list(productModelId);
	}

	private async assertUsable(organizationId: string | null, lines: TProductComponentLine[]): Promise<void> {
		if (lines.length === 0) return;
		const found = new Map((await this.inventory.catalogItemsByIds(lines.map((line) => line.itemId))).map((item) => [item.id, item]));
		for (const line of lines) {
			const item = found.get(line.itemId);
			const usable =
				item !== undefined &&
				!item.archived &&
				item.itemType === line.itemType &&
				// A tenant product may use its own or global items; a global product only global ones.
				(item.organizationId === null || item.organizationId === organizationId);
			if (!usable) throw new ProductComponentInvalidError();
		}
	}

	private async decorate(rows: TProductComponentSelect[]): Promise<TProductComponentRow[]> {
		if (rows.length === 0) return [];
		const items = new Map((await this.inventory.catalogItemsByIds(rows.map((row) => row.itemId))).map((item) => [item.id, item]));
		return rows.map((row) => {
			const item = items.get(row.itemId);
			return {
				id: row.id,
				itemType: row.itemType as TProductComponentRow['itemType'],
				itemId: row.itemId,
				code: item?.code ?? '',
				sku: item?.sku ?? '',
				name: item?.name ?? '',
				categoryId: item?.categoryId ?? null,
				categoryName: item?.categoryName ?? null,
				brand: item?.brand ?? null,
				unitLabel: item?.unitLabel ?? 'pcs',
				quantity: row.quantity,
				onHand: item?.onHand ?? '0',
				sortOrder: row.sortOrder,
				isArchived: !item || item.archived,
			};
		});
	}
}
