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
