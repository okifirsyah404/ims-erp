import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 4: sale (quotations, orders, delivery notes, invoices, receipts, returns, the two render routes). */
export const sale: TOpenApiModule = {
	name: 'sale',
	load: async () => {
		const [quotation, quotationRender, order, delivery, invoice, invoiceRender, receipt, salesReturn, numbering] = await Promise.all([
			import('../../../src/app/sale/controllers/quotation.controller'),
			import('../../../src/app/sale/controllers/quotation-render.controller'),
			import('../../../src/app/sale/controllers/sales-order.controller'),
			import('../../../src/app/sale/controllers/delivery-note.controller'),
			import('../../../src/app/sale/controllers/invoice.controller'),
			import('../../../src/app/sale/controllers/invoice-render.controller'),
			import('../../../src/app/sale/controllers/receipt.controller'),
			import('../../../src/app/sale/controllers/sales-return.controller'),
			import('../../../src/app/sale/controllers/code-numbering.controller'),
		]);
		return [
			quotation.QuotationController.plugin(),
			quotationRender.QuotationRenderController.plugin(),
			order.SalesOrderController.plugin(),
			delivery.DeliveryNoteController.plugin(),
			invoice.InvoiceController.plugin(),
			invoiceRender.InvoiceRenderController.plugin(),
			receipt.ReceiptController.plugin(),
			salesReturn.SalesReturnController.plugin(),
			numbering.SaleCodeNumberingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /sales/quotations/{id}/submit',
		'post /sales/quotations/{id}/revisions',
		'post /sales/quotations/{id}/share-link',
		'post /sales/quotations/{id}/send',
		'post /sales/delivery-notes/{id}/ship',
		'post /sales/invoices/{id}/cancel',
		'post /sales/invoices/{id}/share-link',
		'post /sales/returns/{id}/submit',
	],
};
