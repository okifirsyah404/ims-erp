import { AppError } from '@http/errors';

/** A component model that does not exist or is archived (ADR-0036). */
export class ComponentModelNotFoundError extends AppError {
	constructor() {
		super(404, 'inventory.componentNotFound', 'Component not found');
	}
}

/** A material that does not exist or is archived (ADR-0036). */
export class MaterialNotFoundError extends AppError {
	constructor() {
		super(404, 'inventory.materialNotFound', 'Material not found');
	}
}

/** The SKU is already used in the same catalog and scope. */
export class CatalogSkuTakenError extends AppError {
	constructor() {
		super(409, 'product.skuTaken', 'An item with this SKU already exists in this catalog');
	}
}

/** Archive refused while live units still reference the component model. */
export class CatalogHasUnitsError extends AppError {
	constructor(count: number) {
		super(422, 'product.hasUnits', `Cannot archive a component that still has ${count} live unit(s)`, { count });
	}
}

/**
 * A material limited to one storage warehouse is put into another one (BE-9-2).
 *
 * @param warehouse - Name (or code) of the material's storage warehouse
 */
export class StorageWarehouseMismatchError extends AppError {
	constructor(warehouse: string) {
		super(422, 'inventory.storageWarehouseMismatch', `This material can only be stocked in warehouse ${warehouse}`, { warehouse });
	}
}

/** The storage warehouse of a material cannot change while another warehouse still holds its stock (BE-9-2). */
export class MaterialStockElsewhereError extends AppError {
	constructor(warehouse: string) {
		super(422, 'inventory.materialStockElsewhere', `Warehouse ${warehouse} still holds stock of this material`, { warehouse });
	}
}

/** A component or material category that does not exist or is archived (BE-9-3). */
export class CatalogCategoryNotFoundError extends AppError {
	constructor(status: 404 | 422 = 404) {
		super(status, 'inventory.categoryNotFound', 'Category not found or archived');
	}
}

/** A live category of the same catalog already uses this name (BE-9-3). */
export class CatalogCategoryNameTakenError extends AppError {
	constructor() {
		super(409, 'inventory.categoryNameTaken', 'A category with this name already exists');
	}
}

/** Archive refused while live catalog items still use the category (BE-9-3). */
export class CatalogCategoryInUseError extends AppError {
	constructor(count: number) {
		super(409, 'inventory.categoryInUse', `Cannot archive a category still used by ${count} item(s)`, { count });
	}
}
