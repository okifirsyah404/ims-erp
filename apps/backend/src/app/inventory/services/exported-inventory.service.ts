import { inject, injectable } from 'tsyringe';
import { MOVEMENT_REPOSITORY_TOKEN } from '../constants/di';
import type { IMovementRepository } from '../contracts/movement.repository.interface';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '@app/product/constants/di';
import type { ExportedProductService } from '@app/product/services/exported-product.service';
import {
	COMPONENT_MODEL_REPOSITORY_TOKEN,
	COMPONENT_UNIT_REPOSITORY_TOKEN,
	ITEM_REPOSITORY_TOKEN,
	MATERIAL_REPOSITORY_TOKEN,
	STOCK_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TComponentModelSelect, TComponentUnitSelect, TMaterialSelect } from '@drizzle/schemas/inventory.schema';
import type {
	TComponentUnitRelease,
	TInventoryCatalogItem,
	TPortComponentUnit,
} from '@app/product/contracts/product-counts.port';
import type { TTx } from '@drizzle/types';
import { COMPONENT_UNIT_TRANSITIONS, unitWriteViolation } from '@shared/units/unit-status';
import type {
	IComponentModelRepository,
	IComponentUnitRepository,
	IMaterialRepository,
} from '../contracts/catalog.repository.interface';
import { InventoryRuleViolationError, SerialNotFoundError } from '../errors/inventory.errors';
import type { IItemRepository } from '../contracts/item.repository.interface';
import type { IStockRepository } from '../contracts/stock.repository.interface';

/**
 * Product-kind lookup, resolved lazily.
 *
 * @remarks
 * The product master and the stock facts reference each other once
 * (`ExportedInventoryService` wants a product's kind; `ExportedProductService`
 * wants a product's serial count), which is a genuine cycle in the object
 * graph. Resolving the product facade **lazily, on first use**, is what keeps
 * it out of tsyringe's constructor recursion: both facades are constructed
 * with no dependency on each other, and the edge only exists at call time.
 * Both sides are stateless, so this cannot observe a half-built object.
 * (ADR-0026, "cycle breaking".)
 */
@injectable()
export class ProductKindsPort {
	private facade: Pick<ExportedProductService, 'productKinds' | 'countUnitsInWarehouse' | 'countUnitsByWarehouses'> | null = null;

	constructor(
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly resolveFacade: () => Pick<ExportedProductService, 'productKinds' | 'countUnitsInWarehouse' | 'countUnitsByWarehouses'>,
	) {}

	/** ERP-0320: live product units stored per warehouse. */
	countProductUnitsByWarehouses(warehouseIds: string[]): Promise<Array<{ warehouseId: string; value: number }>> {
		return this.resolveFacade().countUnitsByWarehouses(warehouseIds);
	}

	/** ERP-0320: live product units stored in a warehouse. */
	countProductUnitsInWarehouse(warehouseId: string): Promise<number> {
		return this.resolveFacade().countUnitsInWarehouse(warehouseId);
	}

	/** Kind of each product, keyed by id (missing ids are absent). */
	productKinds(ids: string[]): Promise<Map<string, string>> {
		const facade = this.resolveFacade();
		return facade.productKinds(ids);
	}
}

/**
 * Cross-module export facade of the inventory module.
 *
 * @remarks
 * Consumed by other modules through {@link EXPORTED_INVENTORY_SERVICE_TOKEN}.
 * It depends on **this module's own repositories** plus the `product` module's
 * repository-only facade (a product kind is a product fact), never on another
 * module's *service*, so consumers cannot create a service-to-service cycle.
 * Domain rules stay in the owning services; this class only relays repository
 * queries.
 *
 * ADR-0026 moved the product master to `product` and the warehouse estate to
 * `warehouse`, so the warehouse- and product-shaped methods that used to live
 * here now live in `ExportedWarehouseService` / `ExportedProductService`. What
 * stays here is the physical truth — units, balances, borrowings — and that is
 * what `product` and `warehouse` read back.
 */
@injectable()
export class ExportedInventoryService {
	constructor(
		@inject(ITEM_REPOSITORY_TOKEN)
		private readonly items: Pick<IItemRepository, 'findById' | 'countByWarehouse'>,
		@inject(STOCK_REPOSITORY_TOKEN)
		private readonly stocks: Pick<
			IStockRepository,
			'availableByProducts' | 'availableTotals' | 'countMaterialStocks'
		>,
		@inject(ProductKindsPort)
		private readonly products: ProductKindsPort,
		/** B-29: manual movements for a project; optional for older tests. */
		@inject(MOVEMENT_REPOSITORY_TOKEN)
		private readonly movements?: Pick<IMovementRepository, 'listForProject'>,
		/** ADR-0036 catalogs (ERP-0317); optional for older tests. */
		@inject(COMPONENT_MODEL_REPOSITORY_TOKEN)
		private readonly componentModels?: Pick<IComponentModelRepository, 'findByIds' | 'findBySku' | 'searchIds' | 'categoryNames'>,
		@inject(MATERIAL_REPOSITORY_TOKEN)
		private readonly materials?: Pick<
			IMaterialRepository,
			'findByIds' | 'findBySku' | 'searchIds' | 'categoryNames' | 'quantityTotals' | 'limitedToWarehouse'
		>,
		@inject(COMPONENT_UNIT_REPOSITORY_TOKEN)
		private readonly componentUnits?: Pick<
			IComponentUnitRepository,
			'findById' | 'countInStock' | 'findByIds' | 'findBySerial' | 'searchIds' | 'transition' | 'countInWarehouse' | 'countByWarehouses'
		>,
	) {}

	/**
	 * Component models and materials by id, archived included (the product
	 * module's catalog port, ADR-0036). Unknown ids are absent.
	 */
	async catalogItemsByIds(ids: string[]): Promise<TInventoryCatalogItem[]> {
		const unique = [...new Set(ids)];
		if (unique.length === 0 || !this.componentModels || !this.materials) return [];
		const components = await this.componentModels.findByIds(unique);
		const found = new Set(components.map((row) => row.id));
		const materials = await this.materials.findByIds(unique.filter((id) => !found.has(id)));
		return [...(await this.decorateComponents(components)), ...(await this.decorateMaterials(materials))];
	}

	/** The live component model or material with this SKU in exactly this scope. */
	async catalogItemBySku(organizationId: string | null, sku: string): Promise<TInventoryCatalogItem | null> {
		if (!this.componentModels || !this.materials) return null;
		const component = await this.componentModels.findBySku(organizationId, sku);
		if (component) return (await this.decorateComponents([component]))[0];
		const material = await this.materials.findBySku(organizationId, sku);
		return material ? (await this.decorateMaterials([material]))[0] : null;
	}

	/** Ids of live component models and materials whose SKU or name matches. */
	async searchCatalogIds(search: string): Promise<string[]> {
		if (!this.componentModels || !this.materials) return [];
		const [components, materials] = await Promise.all([
			this.componentModels.searchIds(search),
			this.materials.searchIds(search),
		]);
		return [...components, ...materials];
	}

	/**
	 * The live component unit (BE-9-1 `resolveComponentUnit`).
	 *
	 * @throws {SerialNotFoundError} When the unit is unknown or deleted
	 */
	async resolveComponentUnit(unitId: string): Promise<TComponentUnitSelect> {
		const unit = await this.componentUnits?.findById(unitId);
		if (!unit) throw new SerialNotFoundError();
		return unit;
	}

	private async decorateComponents(rows: TComponentModelSelect[]): Promise<TInventoryCatalogItem[]> {
		if (rows.length === 0) return [];
		const [categories, inStock] = await Promise.all([
			this.componentModels!.categoryNames(rows.flatMap((row) => (row.categoryId ? [row.categoryId] : []))),
			this.componentUnits ? this.componentUnits.countInStock(rows.map((row) => row.id)) : new Map<string, number>(),
		]);
		return rows.map((row) => ({
			id: row.id,
			itemType: 'component',
			organizationId: row.organizationId,
			code: row.code,
			sku: row.sku,
			name: row.name,
			unitLabel: row.unitLabel,
			sellingPrice: row.sellingPrice,
			purchasePrice: row.purchasePrice,
			specification: row.specification,
			imageObjectKey: row.imageObjectKey,
			isActive: row.isActive,
			warrantyMonths: row.warrantyMonths ?? null,
			categoryId: row.categoryId,
			categoryName: row.categoryId ? (categories.get(row.categoryId) ?? null) : null,
			brand: row.brand,
			onHand: String(inStock.get(row.id) ?? 0),
			archived: row.deletedAt !== null,
		}));
	}

	private async decorateMaterials(rows: TMaterialSelect[]): Promise<TInventoryCatalogItem[]> {
		if (rows.length === 0) return [];
		const [categories, totals] = await Promise.all([
			this.materials!.categoryNames(rows.flatMap((row) => (row.categoryId ? [row.categoryId] : []))),
			this.materials!.quantityTotals(rows.map((row) => row.id)),
		]);
		return rows.map((row) => ({
			id: row.id,
			itemType: 'material',
			organizationId: row.organizationId,
			code: row.code,
			sku: row.sku,
			name: row.name,
			unitLabel: row.unitLabel,
			sellingPrice: row.sellingPrice,
			purchasePrice: row.purchasePrice,
			specification: null,
			imageObjectKey: null,
			isActive: row.isActive,
			warrantyMonths: null,
			categoryId: row.categoryId,
			categoryName: row.categoryId ? (categories.get(row.categoryId) ?? null) : null,
			brand: row.brand,
			onHand: totals.get(row.id) ?? '0.000',
			archived: row.deletedAt !== null,
		}));
	}

	/**
	 * Material a project took from the warehouses by manual stock movements
	 * (B-29): each posted issue at quantity x unit cost, and a manual receipt
	 * for the project (material brought back from site) as a negative value.
	 *
	 * @remarks
	 * The project module adds these to the materials shipped on its sales
	 * order's delivery notes. Values are integer IDR minor units.
	 */
	async projectMaterialMovements(
		projectId: string,
	): Promise<Array<{ id: string; code: string; shippedAt: Date | null; value: number }>> {
		if (!this.movements) return [];
		const rows = await this.movements.listForProject(projectId);
		return rows.map((row) => {
			const value = Math.round(Number(row.quantity) * row.unitCost);
			return {
				id: row.id,
				code: row.code,
				shippedAt: row.occurredAt,
				value: row.movementType === 'issue' ? value : -value,
			};
		});
	}

	/**
	 * Alive item units per warehouse, optionally of one item kind.
	 *
	 * @remarks
	 * Used by `warehouse` to decorate its list and detail pages with the
	 * assets and equipment count (every kind unless one is given).
	 */
	async countItemsByWarehouse(
		warehouseIds: string[],
		itemKind?: string,
	): Promise<Array<{ warehouseId: string | null; value: number }>> {
		return this.items.countByWarehouse(warehouseIds, itemKind);
	}

	/**
	 * Whether an alive item unit of the organization exists; the contract method
	 * other modules call before writing an item reference (ADR-0014).
	 */
	async isItemOwnedBy(itemId: string, organizationId: string): Promise<boolean> {
		const item = await this.items.findById(itemId);
		return !!item && item.organizationId === organizationId;
	}

	/**
	 * Available quantity per product, summed over the bins of every warehouse.
	 *
	 * @remarks
	 * `product` needs it twice: the catalogue's stock status and the
	 * warehouse-scoped quantity column of the product list (ADR-0026).
	 */
	async availableByProducts(
		ids: string[],
	): Promise<Array<{ productId: string; available: number }>> {
		if (ids.length === 0) return [];
		return this.stocks.availableByProducts(ids);
	}

	/**
	 * Available quantity per product over every bin, for products that have a
	 * stock row (absent = 0). `product` turns it into its stock range filter.
	 */
	async availableTotals(): Promise<Array<{ productId: string; available: number }>> {
		return this.stocks.availableTotals();
	}

	/**
	 * BE-11-1: the live component unit with exactly this serial number, or
	 * `null` (ticket unit resolution and the B-30 warranty check).
	 */
	async resolveComponentUnitBySerial(
		serialNumber: string,
	): Promise<{ id: string; componentModelId: string; warrantyExpiresOn: string | null } | null> {
		const unit = await this.componentUnits?.findBySerial(serialNumber.trim());
		return unit ? { id: unit.id, componentModelId: unit.componentModelId, warrantyExpiresOn: unit.warrantyExpiresOn ?? null } : null;
	}

	/** BE-10-1 (product inventory port): live component units by id. */
	async componentUnitsByIds(ids: string[]): Promise<TPortComponentUnit[]> {
		const rows = (await this.componentUnits?.findByIds([...new Set(ids)])) ?? [];
		return rows.map((row) => ({
			id: row.id,
			componentModelId: row.componentModelId,
			serialNumber: row.serialNumber,
			status: row.status,
			storageWarehouseId: row.storageWarehouseId,
			warrantyExpiresOn: row.warrantyExpiresOn ?? null,
		}));
	}

	/** BE-10-1 (product inventory port): units whose serial or model name matches. */
	async searchComponentUnitIds(search: string): Promise<string[]> {
		return (await this.componentUnits?.searchIds(search)) ?? [];
	}

	/**
	 * BE-10-1: `in_stock` -> `installed`; the unit leaves its warehouse and bin.
	 * The write is guarded on the current status, so two installs cannot both win.
	 */
	async installComponentUnit(unitId: string, tx?: TTx): Promise<boolean> {
		if (!this.componentUnits) return false;
		const row = await this.componentUnits.transition(
			unitId,
			['in_stock'],
			{ status: 'installed', storageWarehouseId: null, binId: null },
			tx,
		);
		return row !== null;
	}

	/**
	 * BE-10-1: `installed` -> `in_stock` (needs a storage warehouse) or
	 * `damaged` (warehouse kept when given). The storage rule of
	 * {@link unitWriteViolation} is checked first.
	 */
	async releaseComponentUnit(unitId: string, release: TComponentUnitRelease, tx?: TTx): Promise<boolean> {
		if (!this.componentUnits) return false;
		const violation = unitWriteViolation(COMPONENT_UNIT_TRANSITIONS, 'installed', release.status, release);
		if (violation) throw new InventoryRuleViolationError(`Unit storage: ${violation}`);
		const row = await this.componentUnits.transition(unitId, ['installed'], release, tx);
		return row !== null;
	}

	/**
	 * Live materials whose storage warehouse is this one (BE-9-2): the
	 * warehouse module refuses to archive it while any exist.
	 */
	async materialsLimitedTo(warehouseId: string): Promise<Array<{ id: string; code: string; name: string }>> {
		return this.materials ? this.materials.limitedToWarehouse(warehouseId) : [];
	}

	/**
	 * Live product and component units stored in a warehouse (archive guard).
	 * ERP-0320: read from the unit tables the documents now write, not from
	 * `item_serials`.
	 */
	async countLiveUnits(warehouseId: string): Promise<number> {
		const [products, components] = await Promise.all([
			this.products.countProductUnitsInWarehouse(warehouseId),
			this.componentUnits ? this.componentUnits.countInWarehouse(warehouseId) : 0,
		]);
		return products + components;
	}

	/** Distinct products with a positive on-hand balance per warehouse. */
	async countMaterialStocks(
		warehouseIds: string[],
	): Promise<Array<{ warehouseId: string | null; value: number }>> {
		const rows = await this.stocks.countMaterialStocks(warehouseIds);
		const counts = new Map<string, number>();
		for (const row of rows) {
			if (row.warehouseId === null) continue;
			counts.set(row.warehouseId, (counts.get(row.warehouseId) ?? 0) + 1);
		}
		return [...counts].map(([warehouseId, value]) => ({ warehouseId, value }));
	}

	/**
	 * Live units per warehouse, keyed by unit table (`product`, `component`).
	 *
	 * @remarks
	 * ERP-0320: read from `product.product_units` (through the product facade)
	 * and `inventory.component_units`, the tables the documents write.
	 */
	async countSerialKindsByWarehouse(
		warehouseIds: string[],
	): Promise<Array<{ warehouseId: string | null; key: string; value: number }>> {
		if (warehouseIds.length === 0) return [];
		const [products, components] = await Promise.all([
			this.products.countProductUnitsByWarehouses(warehouseIds),
			this.componentUnits ? this.componentUnits.countByWarehouses(warehouseIds) : [],
		]);
		return [
			...products.map((row) => ({ ...row, key: 'product' })),
			...components.map((row) => ({ ...row, key: 'component' })),
		];
	}
}
