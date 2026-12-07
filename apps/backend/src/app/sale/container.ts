import { ReceiptLedgerService } from './services/receipt-ledger.service';
import { InvoiceBillingService } from './services/invoice-billing.service';
import { InvoicePaymentPortService } from './services/invoice-payment.port.service';
import { ExportedInvoiceService } from './services/exported-invoice.service';
import { QuotationRepository } from './repositories/quotation.repository';
import { SaleCodeNumberingRepository } from './repositories/code-numbering.repository';
import { ExportedOrderService } from './services/exported-order.service';
import { SaleNumberingService } from './services/sale-numbering.service';
import { QuotationService } from './services/quotation.service';
import { SalesOrderRepository } from './repositories/sales-order.repository';
import { SalesOrderService } from './services/sales-order.service';
import { SalesBillingService } from './services/sales-billing.service';
import { DeliveryNoteRepository } from './repositories/delivery-note.repository';
import { DeliveryNoteService } from './services/delivery-note.service';
import { SalesFulfilmentService } from './services/sales-fulfilment.service';
import { SalesReturnRepository } from './repositories/sales-return.repository';
import { SalesReturnService } from './services/sales-return.service';
import { InvoiceRepository } from './repositories/invoice.repository';
import { InvoiceService } from './services/invoice.service';
import { TicketBillingService } from './services/ticket-billing.service';
import { InvoiceLookupService } from './services/invoice-lookup.service';
import { QuotationDeliveryService } from './services/quotation-delivery.service';
import { InvoiceDeliveryService } from './services/invoice-delivery.service';
import { BullQuotationSentDispatcher } from './queues/quotation-sent.queue';
import {
	QUOTATION_REPOSITORY_TOKEN,
	SALE_CODE_NUMBERING_REPOSITORY_TOKEN,
	SALE_NUMBERING_SERVICE_TOKEN,
	EXPORTED_ORDER_SERVICE_TOKEN,
	TICKET_BILLING_SERVICE_TOKEN,
	QUOTATION_SERVICE_TOKEN,
	SALES_ORDER_REPOSITORY_TOKEN,
	SALES_ORDER_SERVICE_TOKEN,
	SALES_BILLING_SERVICE_TOKEN,
	DELIVERY_NOTE_REPOSITORY_TOKEN,
	DELIVERY_NOTE_SERVICE_TOKEN,
	SALES_FULFILMENT_SERVICE_TOKEN,
	INVOICE_LOOKUP_SERVICE_TOKEN,
	QUOTATION_DELIVERY_SERVICE_TOKEN,
	QUOTATION_SENT_DISPATCHER_TOKEN,
	SALES_RETURN_REPOSITORY_TOKEN,
	SALES_RETURN_SERVICE_TOKEN,
} from './constants/di';
import {
	INVOICE_REPOSITORY_TOKEN,
	INVOICE_SERVICE_TOKEN,
	INVOICE_BILLING_SERVICE_TOKEN,
	INVOICE_DELIVERY_SERVICE_TOKEN,
	INVOICE_PAYMENT_PORT_TOKEN,
	RECEIPT_LEDGER_SERVICE_TOKEN,
	EXPORTED_INVOICE_SERVICE_TOKEN,
} from './constants/ar-di';

import type { DependencyContainer } from 'tsyringe';

import { AUDIT_SERVICE_TOKEN } from '@app/audit/constants/di';
import type { AuditService } from '@app/audit/services/audit.service';
import { AuditWriter } from '@shared/audit';
import { SALES_AUDIT_WRITER_TOKEN } from './constants/di';
export * from './constants/di';

/**
 * Registers the sales module's repositories and service.
 *
 * @remarks
 * All bindings are class registrations on symbol tokens; consumers
 * depend on the repository/service contracts rather than concrete classes.
 *
 * @param container - The tsyringe container to populate
 */
export function registerSales(container: DependencyContainer): void {
	// P7-1: this module's audit writer (mandatory approvals use recordInTx).
	container.register(SALES_AUDIT_WRITER_TOKEN, {
		useFactory: (c) => new AuditWriter(c.resolve<AuditService>(AUDIT_SERVICE_TOKEN)),
	});
	container.register(QUOTATION_REPOSITORY_TOKEN, {
		useClass: QuotationRepository,
	});
	container.register(SALE_CODE_NUMBERING_REPOSITORY_TOKEN, { useClass: SaleCodeNumberingRepository });
	container.register(SALE_NUMBERING_SERVICE_TOKEN, { useClass: SaleNumberingService });
	container.register(EXPORTED_ORDER_SERVICE_TOKEN, { useClass: ExportedOrderService });
	container.register(INVOICE_REPOSITORY_TOKEN, {
		useClass: InvoiceRepository,
	});
	container.register(INVOICE_SERVICE_TOKEN, { useClass: InvoiceService });
	// B-31: whether a paid ticket is billed; requires `registerTicket` (ExportedTicketService).
	container.register(TICKET_BILLING_SERVICE_TOKEN, { useClass: TicketBillingService });
	container.register(SALES_RETURN_REPOSITORY_TOKEN, { useClass: SalesReturnRepository });
	container.register(SALES_RETURN_SERVICE_TOKEN, { useClass: SalesReturnService });
	container.register(INVOICE_BILLING_SERVICE_TOKEN, { useClass: InvoiceBillingService });
	// ADR-0023: the payment module records online receipts through this port.
	container.register(INVOICE_PAYMENT_PORT_TOKEN, { useClass: InvoicePaymentPortService });
	container.register(RECEIPT_LEDGER_SERVICE_TOKEN, { useClass: ReceiptLedgerService });
	// Consumed by Accounting: never let another module read sales.invoices directly.
	container.register(EXPORTED_INVOICE_SERVICE_TOKEN, { useClass: ExportedInvoiceService });
	container.register(INVOICE_LOOKUP_SERVICE_TOKEN, {
		useClass: InvoiceLookupService,
	});
	container.register(QUOTATION_SERVICE_TOKEN, {
		useClass: QuotationService,
	});
	container.register(SALES_ORDER_REPOSITORY_TOKEN, { useClass: SalesOrderRepository });
	container.register(SALES_ORDER_SERVICE_TOKEN, { useClass: SalesOrderService });
	container.register(SALES_BILLING_SERVICE_TOKEN, { useClass: SalesBillingService });
	container.register(DELIVERY_NOTE_REPOSITORY_TOKEN, { useClass: DeliveryNoteRepository });
	container.register(DELIVERY_NOTE_SERVICE_TOKEN, { useClass: DeliveryNoteService });
	container.register(SALES_FULFILMENT_SERVICE_TOKEN, { useClass: SalesFulfilmentService });
	container.register(QUOTATION_SENT_DISPATCHER_TOKEN, { useClass: BullQuotationSentDispatcher });
	container.register(QUOTATION_DELIVERY_SERVICE_TOKEN, { useClass: QuotationDeliveryService });
	// B-41: invoice PDF link (download, WhatsApp, email without an integration).
	container.register(INVOICE_DELIVERY_SERVICE_TOKEN, { useClass: InvoiceDeliveryService });
}
