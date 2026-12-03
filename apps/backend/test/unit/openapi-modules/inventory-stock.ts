import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 6a: inventory stock (ledger, valuation, serial units, adjustments). */
export const inventoryStock: TOpenApiModule = {
	name: 'inventory-stock',
	load: async () => {
		const { StockController } = await import('../../../src/app/inventory/controllers/stock.controller');
		const { StockValuationController } = await import('../../../src/app/inventory/controllers/stock-valuation.controller');
		const { SerialUnitController } = await import('../../../src/app/inventory/controllers/serial-unit.controller');
		const { AdjustmentController } = await import('../../../src/app/inventory/controllers/adjustment.controller');
		const { InventoryCodeNumberingController } = await import('../../../src/app/inventory/controllers/code-numbering.controller');
		return [
			StockController.plugin(),
			StockValuationController.plugin(),
			SerialUnitController.plugin(),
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
