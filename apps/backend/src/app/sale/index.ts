/**
 * Public entry point of the sales module.
 *
 * @remarks
 * Exports the module's HTTP surface as a single Elysia factory
 * (`salesModule()`) plus the composition-root registration, so
 * `src/app/app.ts` only mounts `.use(salesModule())` and never lists
 * the module's controllers individually. Mirrors every other module
 * entry point.
 */
import Elysia from 'elysia';

import { SaleCodeNumberingController } from './controllers/code-numbering.controller';
import { DeliveryNoteController } from './controllers/delivery-note.controller';
import { InvoiceController } from './controllers/invoice.controller';
import { QuotationController } from './controllers/quotation.controller';
import { QuotationRenderController } from './controllers/quotation-render.controller';
import { InvoiceRenderController } from './controllers/invoice-render.controller';
import { ReceiptController } from './controllers/receipt.controller';
import { SalesOrderController } from './controllers/sales-order.controller';
import { SalesReturnController } from './controllers/sales-return.controller';

export { registerSales } from './container';
export { registerQuotationFollowUpSchedule } from './queues/quotation-follow-up.queue';
export { startQuotationFollowUpWorker } from './queues/quotation-follow-up.worker';
export { startQuotationSentWorker } from './queues/quotation-sent.worker';

/** Contract the payment module uses for invoices and receipts (ADR-0023). */
export { INVOICE_PAYMENT_PORT_TOKEN, EXPORTED_INVOICE_SERVICE_TOKEN } from './constants/ar-di';
export type { IExportedInvoiceService } from './contracts/exported-invoice.contract';
export type { IInvoicePaymentPort } from './contracts/invoice-payment.port';
export { InvoiceNotFoundError, InvoiceNotPayableError } from './errors/invoice.errors';

/** Elysia instance mounting every sales controller, in route order. */
export function salesModule() {
	return new Elysia({ name: 'sales' })
		// Static `/code-numberings` routes: settings of this module's series.
		.use(SaleCodeNumberingController.plugin())
		.use(QuotationController.plugin())
		.use(QuotationRenderController.plugin())
		.use(InvoiceRenderController.plugin())
		.use(SalesOrderController.plugin())
		.use(DeliveryNoteController.plugin())
		.use(SalesReturnController.plugin())
		.use(InvoiceController.plugin())
		.use(ReceiptController.plugin());
}
