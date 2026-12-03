import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 6b: inventory items (items, categories, item operations, borrowing). */
export const inventoryItems: TOpenApiModule = {
	name: 'inventory-items',
	load: async () => {
		const { ItemController } = await import('../../../src/app/inventory/controllers/item.controller');
		const { ItemCategoryController } = await import('../../../src/app/inventory/controllers/item-category.controller');
		const { ItemOperationsController } = await import('../../../src/app/inventory/controllers/item-operations.controller');
		const { BorrowingRequestController, BorrowingController } = await import('../../../src/app/inventory/controllers/borrowing.controller');
		return [
			ItemController.plugin(),
			ItemCategoryController.plugin(),
			ItemOperationsController.plugin(),
			BorrowingRequestController.plugin(),
			BorrowingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /inventory/items/{id}/reactivate',
		'post /inventory/disposals/{id}/approve',
		'post /inventory/disposals/{id}/execute',
		'post /inventory/disposals/{id}/cancel',
		'post /inventory/borrowing-requests/{id}/submit',
		'post /inventory/borrowing-requests/{id}/approve',
		'post /inventory/borrowing-requests/{id}/reject',
		'post /inventory/borrowing-requests/{id}/cancel',
		'post /inventory/borrowing-requests/{id}/issue',
		'post /inventory/borrowings/{id}/close',
	],
};
