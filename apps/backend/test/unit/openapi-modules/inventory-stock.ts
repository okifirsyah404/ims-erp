import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 6a: inventory stock (ledger, valuation, adjustments), the component/material catalogs (ERP-0292) and their categories (ERP-0293). */
export const inventoryStock: TOpenApiModule = {
	name: 'inventory-stock',
	load: async () => {
		const { StockController } = await import('../../../src/app/inventory/controllers/stock.controller');
		const { StockValuationController } = await import('../../../src/app/inventory/controllers/stock-valuation.controller');
		const { ComponentModelController } = await import('../../../src/app/inventory/controllers/component-model.controller');
		const { ComponentStockUnitController } = await import('../../../src/app/inventory/controllers/component-stock-unit.controller');
		const { MaterialController } = await import('../../../src/app/inventory/controllers/material.controller');
		const { ComponentCategoryController } = await import('../../../src/app/inventory/controllers/component-category.controller');
		const { MaterialCategoryController } = await import('../../../src/app/inventory/controllers/material-category.controller');
		const { AdjustmentController } = await import('../../../src/app/inventory/controllers/adjustment.controller');
		const { InventoryCodeNumberingController } = await import('../../../src/app/inventory/controllers/code-numbering.controller');
		return [
			StockController.plugin(),
			StockValuationController.plugin(),
			ComponentModelController.plugin(),
			ComponentStockUnitController.plugin(),
			MaterialController.plugin(),
			ComponentCategoryController.plugin(),
			MaterialCategoryController.plugin(),
			AdjustmentController.plugin(),
			InventoryCodeNumberingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /stock/movements/{id}/reverse',
		'post /stock/adjustments/{id}/submit',
		'post /stock/adjustments/{id}/cancel',
		'post /stock/adjustments/{id}/post',
	],
};
