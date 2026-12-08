import type { TUnitWarehouseValue } from '@shared/units/unit-move';
import type { IUnitLedgerPort } from '@shared/units/unit-move';
import type {
	InstallRemovalReason,
	TInstalledComponentSelect,
	TProductModelSelect,
	TProductUnitSelect,
} from '@drizzle/schemas/product.schema';
import type { TTx } from '@drizzle/types';
import { inject, injectable } from 'tsyringe';
import {
	INSTALLED_COMPONENT_REPOSITORY_TOKEN,
	PRODUCT_CATEGORY_REPOSITORY_TOKEN,
	PRODUCT_INVENTORY_PORT_TOKEN,
	PRODUCT_REPOSITORY_TOKEN,
	PRODUCT_UNIT_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TInventoryCatalogItem, TProductInventoryPort } from '../contracts/product-counts.port';
import type { IProductRepository } from '../contracts/product.repository.interface';
import type { IProductCategoryRepository } from '../contracts/product-category.repository.interface';
import type { IProductUnitRepository } from '../contracts/product-unit.repository.interface';
import type { IInstalledComponentRepository } from '../contracts/installed-component.repository.interface';
import {
	ProductCategorySlugTakenError,
	ProductNotFoundError,
	ProductSkuTakenError,
	ProductUnitNotFoundError,
} from '../errors/product.errors';
import type { ProductService } from './product.service';
import type { ProductCategoryService } from './product-category.service';

/** BE-3-5: an installation period (unix-ms timestamps at the API, `Date` here). */
export type TInstallationPeriod = { startedAt: Date | null; finishedAt: Date | null };

/**
 * Cross-module export facade of the product module.
 *
 * @remarks
 * Consumed through {@link EXPORTED_PRODUCT_SERVICE_TOKEN}. It depends only on
 * the module's own repositories plus the inventory catalog port, never on a
 * service, so no service-to-service cycle can form (ADR-0026).
 *
 * ADR-0036 (ERP-0317): the catalog is three tables. Product models are read
 * here; components and materials come from `inventory` through
 * {@link TProductInventoryPort}. The document modules store `item_type` +
 * `item_id` (ERP-0320/0296) but still ask this facade about any catalog id,
 * so every lookup answers for all three kinds with the same snapshot shape
 * (`productKind` says which catalog it came from).
 */
@injectable()
export class ExportedProductService {
	constructor(
		@inject(PRODUCT_REPOSITORY_TOKEN)
		private readonly products: Pick<
			IProductRepository,
			'findById' | 'findBySku' | 'findByIds' | 'findActiveByIds' | 'searchByNameOrSku'
		>,
		@inject(PRODUCT_CATEGORY_REPOSITORY_TOKEN)
		private readonly categories: Pick<IProductCategoryRepository, 'findById' | 'findBySlug'>,
		@inject(PRODUCT_INVENTORY_PORT_TOKEN)
		private readonly inventory: TProductInventoryPort,
		@inject(PRODUCT_UNIT_REPOSITORY_TOKEN)
		private readonly units?: Pick<
			IProductUnitRepository,
			'findById' | 'findByIds' | 'findBySerial' | 'serialsIn' | 'serialsTaken' | 'unitsBySerials' | 'createUnits' | 'moveBySerials' | 'countInWarehouse' | 'countByWarehouses' | 'unitValueByWarehouse'
		> &
			Partial<Pick<IProductUnitRepository, 'update'>>,
		/** BE-10-1: installs, read for the component unit detail; optional for older tests. */
		@inject(INSTALLED_COMPONENT_REPOSITORY_TOKEN)
		private readonly installs?: Pick<IInstalledComponentRepository, 'currentOfComponentUnits' | 'listOfComponentUnit'>,
	) {}

	/**
	 * BE-3-5: copies a project's installation period to product units.
	 *
	 * @remarks
	 * For each field, a unit takes the new value when its own value is empty
	 * or still equals the project's previous value (`previous`), so a value
	 * edited by hand is kept. `previous = null` (a late delivery) fills empty
	 * values only. A unit whose result would finish before it starts keeps its
	 * values. Unknown or removed ids are skipped.
	 *
	 * @returns The number of units changed
	 */
	async setInstallationPeriod(
		unitIds: string[],
		period: TInstallationPeriod,
		previous: TInstallationPeriod | null,
		tx?: TTx,
	): Promise<number> {
		if (!this.units?.update || unitIds.length === 0) return 0;
		const ms = (value: Date | null | undefined) => (value ? value.getTime() : null);
		const rows = await this.units.findByIds([...new Set(unitIds)], tx);
		let changed = 0;
		for (const unit of rows) {
			const follow = (current: Date | null, before: Date | null, next: Date | null) =>
				current === null || (previous !== null && ms(current) === ms(before)) ? next : current;
			const startedAt = follow(unit.installationStartedAt ?? null, previous?.startedAt ?? null, period.startedAt);
			const finishedAt = follow(unit.installationFinishedAt ?? null, previous?.finishedAt ?? null, period.finishedAt);
			if (startedAt && finishedAt && finishedAt.getTime() < startedAt.getTime()) continue;
			if (ms(startedAt) === ms(unit.installationStartedAt) && ms(finishedAt) === ms(unit.installationFinishedAt)) continue;
			await this.units.update(unit.id, { installationStartedAt: startedAt, installationFinishedAt: finishedAt }, tx);
			changed += 1;
		}
		return changed;
	}

	/**
	 * BE-11-1: the live product unit with exactly this serial number, or `null`
	 * (ticket unit resolution and the B-30 warranty check).
	 */
	async resolveProductUnitBySerial(
		serialNumber: string,
	): Promise<{ id: string; productModelId: string; warrantyExpiresOn: string | null } | null> {
		const unit = await this.units?.findBySerial(serialNumber.trim());
		return unit ? { id: unit.id, productModelId: unit.productModelId, warrantyExpiresOn: unit.warrantyExpiresOn ?? null } : null;
	}

	/**
	 * ERP-0320 (BE-9-1 ownership): the product unit writes of receipts,
	 * deliveries, returns and manual moves. Inventory calls these through the
	 * facade, in its own transaction; the product module stays the only writer
	 * of `product.product_units`.
	 */
	/** ERP-0320: live product units stored in a warehouse (warehouse archive guard, read by inventory). */
	async countUnitsInWarehouse(warehouseId: string): Promise<number> {
		return this.units ? this.units.countInWarehouse(warehouseId) : 0;
	}

	/** ERP-0320: live product units stored per warehouse (warehouse kind counts, read by inventory). */
	async countUnitsByWarehouses(warehouseIds: string[]): Promise<Array<{ warehouseId: string; value: number }>> {
		return this.units ? this.units.countByWarehouses(warehouseIds) : [];
	}

	/** ERP-0322 (BE-8-2): `in_stock` product units and their summed own cost per warehouse (stock valuation, read by inventory). */
	async unitValueByWarehouse(warehouseIds?: string[]): Promise<TUnitWarehouseValue[]> {
		return this.units ? this.units.unitValueByWarehouse(warehouseIds) : [];
	}

	productUnitLedger(): IUnitLedgerPort {
		const units = this.units;
		if (!units) throw new Error('ExportedProductService: product units are not wired');
		return {
			serialsIn: (modelId, warehouseId, statuses) => units.serialsIn(modelId, warehouseId, statuses),
			serialsTaken: (serials) => units.serialsTaken(serials),
			unitsBySerials: (modelId, serials, statuses) => units.unitsBySerials(modelId, serials, statuses),
			createUnits: (modelId, rows, tx) => units.createUnits(modelId, rows, tx),
			moveBySerials: (modelId, serials, move, tx) => units.moveBySerials(modelId, serials, move, tx),
		};
	}

	/** BE-10-1: every install of a component unit, newest first (component unit detail history). */
	async listInstallsOfComponentUnit(componentUnitId: string): Promise<TComponentUnitInstall[]> {
		if (!this.installs) return [];
		return this.describeInstalls(await this.installs.listOfComponentUnit(componentUnitId));
	}

	/** BE-10-1: the current install per component unit (`installedIn` of the component unit list and detail). */
	async currentInstallsOfComponentUnits(componentUnitIds: string[]): Promise<Map<string, TComponentUnitInstall>> {
		if (!this.installs || componentUnitIds.length === 0) return new Map();
		const rows = await this.describeInstalls(await this.installs.currentOfComponentUnits(componentUnitIds));
		return new Map(rows.map((row) => [row.componentUnitId, row]));
	}

	private async describeInstalls(rows: TInstalledComponentSelect[]): Promise<TComponentUnitInstall[]> {
		if (rows.length === 0) return [];
		const units = new Map(
			((await this.units?.findByIds([...new Set(rows.map((row) => row.productUnitId))])) ?? []).map((unit) => [unit.id, unit]),
		);
		const models = new Map(
			(await this.products.findByIds([...new Set([...units.values()].map((unit) => unit.productModelId))])).map((model) => [
				model.id,
				model,
			]),
		);
		return rows.map((row) => {
			const unit = units.get(row.productUnitId);
			const model = unit ? models.get(unit.productModelId) : undefined;
			return {
				installId: row.id,
				componentUnitId: row.componentUnitId ?? '',
				productUnitId: row.productUnitId,
				productUnitSerialNumber: unit?.serialNumber ?? null,
				productModelId: unit?.productModelId ?? null,
				productModelName: model?.name ?? null,
				installedAt: row.installedAt,
				installedByUserId: row.installedByUserId,
				removedAt: row.removedAt,
				removedByUserId: row.removedByUserId,
				removalReason: (row.removalReason as InstallRemovalReason | null) ?? null,
			};
		});
	}

	/**
	 * The alive catalog item (product, component or material).
	 *
	 * @throws {ProductNotFoundError} When the id is unknown or archived
	 */
	async assertProduct(productId: string): Promise<TProductSnapshot> {
		const product = await this.products.findById(productId);
		if (product) return fromModel(product);
		const [item] = await this.inventory.catalogItemsByIds([productId]);
		if (!item || item.archived) throw new ProductNotFoundError();
		return fromCatalog(item);
	}

	/** {@link assertProduct} under the name the document modules call (ADR-0036: any catalog). */
	getProduct(productId: string): Promise<TProductSnapshot> {
		return this.assertProduct(productId);
	}

	/** Whether an alive, active catalog item exists. */
	async isProductActive(productId: string): Promise<boolean> {
		const [product] = await this.products.findActiveByIds([productId]);
		if (product) return true;
		const [item] = await this.inventory.catalogItemsByIds([productId]);
		return !!item && !item.archived && item.isActive;
	}

	/** Catalog items by id, archived included (historical labels and snapshots). */
	async productsById(ids: string[]): Promise<Map<string, TProductSnapshot>> {
		const unique = [...new Set(ids)];
		if (unique.length === 0) return new Map();
		const rows = await this.products.findByIds(unique);
		const map = new Map(rows.map((row) => [row.id, fromModel(row)]));
		const rest = unique.filter((id) => !map.has(id));
		if (rest.length > 0) {
			for (const item of await this.inventory.catalogItemsByIds(rest)) map.set(item.id, fromCatalog(item));
		}
		return map;
	}

	/** Catalog item names by id. */
	async getNameMap(ids: string[]): Promise<Map<string, string>> {
		const map = await this.productsById(ids);
		return new Map([...map].map(([id, product]) => [id, product.name]));
	}

	/** Catalog items whose SKU or name matches a free-text search. */
	async findBySearch(search: string): Promise<Array<{ id: string }>> {
		const [models, others] = await Promise.all([
			this.products.searchByNameOrSku(search),
			this.inventory.searchCatalogIds(search),
		]);
		return [...models, ...others.map((id) => ({ id }))];
	}

	/** The catalog (`product | component | material`) of each id. */
	async productKinds(ids: string[]): Promise<Map<string, string>> {
		const map = await this.productsById(ids);
		return new Map([...map].map(([id, product]) => [id, product.productKind]));
	}

	/**
	 * The live product unit (BE-9-1 `resolveProductUnit`).
	 *
	 * @throws {ProductUnitNotFoundError} When the unit is unknown or deleted
	 */
	async resolveProductUnit(unitId: string): Promise<TProductUnitSelect> {
		const unit = await this.units?.findById(unitId);
		if (!unit) throw new ProductUnitNotFoundError();
		return unit;
	}

	/**
	 * Throws unless the category exists and is active.
	 *
	 * @throws {ProductNotFoundError} When the category id is unknown
	 */
	async assertCategoryUsable(categoryId: string): Promise<void> {
		const category = await this.categories.findById(categoryId);
		if (!category || category.deletedAt || !category.isActive) {
			throw new ProductNotFoundError();
		}
	}

	/** Category names by id (finance profitability by business line, ERP-0150). */
	async categoryNames(ids: string[]): Promise<Map<string, string>> {
		const names = new Map<string, string>();
		for (const id of new Set(ids)) {
			const category = await this.categories.findById(id);
			if (category) names.set(id, category.name);
		}
		return names;
	}

	/** Whether the product category exists and is usable. */
	async categoryExists(categoryId: string): Promise<boolean> {
		const category = await this.categories.findById(categoryId);
		return !!category && !category.deletedAt && category.isActive;
	}

	/**
	 * Throws unless the slug is free.
	 *
	 * @throws {ProductCategorySlugTakenError} When another live category uses it
	 */
	async assertCategorySlugFree(slug: string): Promise<void> {
		const existing = await this.categories.findBySlug(slug);
		if (existing) throw new ProductCategorySlugTakenError();
	}

	/**
	 * L-12-D: alive products by SKU (lower-cased key) for the opening stock
	 * import; a SKU of the organization wins over a company-wide one.
	 */
	async productsBySku(organizationId: string | null, skus: string[]): Promise<Map<string, TProductSnapshot>> {
		const found = new Map<string, TProductSnapshot>();
		for (const sku of new Set(skus.map((value) => value.trim()).filter(Boolean))) {
			const found1 = await this.findAnyBySku(organizationId, sku);
			const row = found1 ?? (organizationId ? await this.findAnyBySku(null, sku) : null);
			if (row) found.set(sku.toLowerCase(), row);
		}
		return found;
	}

	/** A product model or inventory catalog item with this SKU in exactly this scope. */
	private async findAnyBySku(organizationId: string | null, sku: string): Promise<TProductSnapshot | null> {
		const model = await this.products.findBySku(organizationId, sku);
		if (model) return fromModel(model);
		const item = await this.inventory.catalogItemBySku(organizationId, sku);
		return item ? fromCatalog(item) : null;
	}

	/**
	 * Throws unless the SKU is free among the product models of the scope.
	 *
	 * @throws {ProductSkuTakenError} When another live product model uses it
	 */
	async assertSkuFree(organizationId: string | null, sku: string): Promise<void> {
		const existing = await this.products.findBySku(organizationId, sku);
		if (existing) throw new ProductSkuTakenError();
	}

}

/** One install of a component unit as other modules read it (BE-10-1). */
export type TComponentUnitInstall = {
	installId: string;
	componentUnitId: string;
	productUnitId: string;
	productUnitSerialNumber: string | null;
	productModelId: string | null;
	productModelName: string | null;
	installedAt: Date;
	installedByUserId: string | null;
	removedAt: Date | null;
	removedByUserId: string | null;
	removalReason: InstallRemovalReason | null;
};

function fromModel(row: TProductModelSelect): TProductSnapshot {
	return {
		id: row.id,
		code: row.code,
		sku: row.sku,
		name: row.name,
		unitLabel: row.unitLabel,
		sellingPrice: row.sellingPrice,
		purchasePrice: row.purchasePrice,
		specification: row.specification,
		productKind: 'product',
		imageObjectKey: row.imageObjectKey,
		isActive: row.isActive,
		organizationId: row.organizationId,
		isSerialized: true,
		isStockTracked: true,
		productCategoryId: row.productCategoryId ?? null,
		warrantyMonths: row.warrantyMonths ?? null,
	};
}

function fromCatalog(item: TInventoryCatalogItem): TProductSnapshot {
	return {
		id: item.id,
		code: item.code,
		sku: item.sku,
		name: item.name,
		unitLabel: item.unitLabel,
		sellingPrice: item.sellingPrice,
		purchasePrice: item.purchasePrice,
		specification: item.specification,
		productKind: item.itemType,
		imageObjectKey: item.imageObjectKey,
		isActive: item.isActive,
		// ADR-0036: components are units, materials are quantities.
		organizationId: item.organizationId,
		isSerialized: item.itemType === 'component',
		isStockTracked: true,
		// Component/material categories are not product categories (revenue rules key on those).
		productCategoryId: null,
		warrantyMonths: item.warrantyMonths,
	};
}

/** Everything another module may read about one product. */
export type TProductSnapshot = {
	id: string;
	/** Owning organization; `null` = a global item. */
	organizationId?: string | null;
	code: string;
	sku: string;
	name: string;
	unitLabel: string;
	/** Exact integer IDR minor units. */
	sellingPrice: number;
	purchasePrice: number;
	specification: string | null;
	/** The catalog the item comes from: `product`, `component` or `material` (ADR-0036). */
	productKind: string;
	imageObjectKey: string | null;
	isActive: boolean;
	/** Tracked as units (products and components); `false` for materials. */
	isSerialized: boolean;
	/** Always `true` since ADR-0036 (kept for the document modules until I6). */
	isStockTracked: boolean;
	/** Revenue posting-rule discriminator (ERP-0135). */
	productCategoryId: string | null;
	/** Standard customer warranty in months for a sale without a project (B-30); null = none. */
	warrantyMonths?: number | null;
};

/** Type-only re-exports for the module's own services. */
export type { ProductCategoryService, ProductService };
