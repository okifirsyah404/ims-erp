import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 5: procurement (purchase requests, orders, goods receipts, returns, term templates). */
export const procurement: TOpenApiModule = {
	name: 'procurement',
	load: async () => {
		const [request, order, receipt, purchaseReturn, template, numbering] = await Promise.all([
			import('../../../src/app/procurement/controllers/purchase-request.controller'),
			import('../../../src/app/procurement/controllers/purchase-order.controller'),
			import('../../../src/app/procurement/controllers/goods-receipt.controller'),
			import('../../../src/app/procurement/controllers/purchase-return.controller'),
			import('../../../src/app/procurement/controllers/purchase-term-template.controller'),
			import('../../../src/app/procurement/controllers/code-numbering.controller'),
		]);
		return [
			request.PurchaseRequestController.plugin(),
			order.PurchaseOrderController.plugin(),
			receipt.GoodsReceiptController.plugin(),
			purchaseReturn.PurchaseReturnController.plugin(),
			template.PurchaseTermTemplateController.plugin(),
			numbering.ProcurementCodeNumberingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /procurement/purchase-requests/{id}/submit',
		'post /procurement/purchase-requests/{id}/approve',
		'post /procurement/purchase-orders/{id}/submit',
		'post /procurement/purchase-returns/{id}/submit',
	],
};
