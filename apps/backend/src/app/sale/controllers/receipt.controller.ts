import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import type { TReceiptSelect } from '@drizzle/schemas/sale.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok, okPaginated } from '@http/response';
import {
	reasonSchema,
	receiptIdParamSchema,
	receiptListQuerySchema,
} from '../contracts/invoice.contract';
import { receiptRowSchema, receiptSchema } from '../contracts/invoice-response.contract';
import type { InvoiceService } from '../services/invoice.service';
import { INVOICE_SERVICE_TOKEN } from '../constants/ar-di';

/** `/docs` must match what the invoice service returns for receipts. */
export type TReceiptDocs = [
	AssertDoc<DocFits<TReceiptSelect, typeof receiptSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<InvoiceService['listReceipts']>>['data'][number], typeof receiptRowSchema>>,
];

/**
 * REST controller for receipts (kwitansi, `/receipts`).
 *
 * @remarks
 * `receipt:read` and `receipt:reverse` are enforced by the `erp` guard.
 * Codes are minted by the numbering authority (`KW-…`). Recording a receipt
 * is exposed as `POST /invoices/:id/receipts` on the invoice controller.
 */
export class ReceiptController {
	/** Builds the Elysia plugin mounting `/receipts`. */
	static plugin() {
		const invoices = container.resolve<InvoiceService>(INVOICE_SERVICE_TOKEN);

		const ctxOf = (erp: ErpContext) => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
		});

		return domainPlugin({
			name: 'receipts',
			prefix: '/sales/receipts',
			tags: ['Sales'],
			guards: 'erp',
		})
			.get(
				'',
				async ({ query, erp }) =>
					okPaginated(
						await invoices.listReceipts(
							erp.organizationId,
							receiptListQuerySchema.parse(query),
						),
					),
				{
					erp: { permission: ['receipt:read'] },
					detail: routeDoc({
						summary: 'List receipts',
						description:
							'One page of the organization’s receipts (kwitansi), each with its invoice number and customer name. Filter by status or free text over receipt code, reference, invoice code and customer. Recording a receipt is `POST /sales/invoices/{id}/receipts`.',
						permission: ['receipt:read'],
						query: receiptListQuerySchema,
						response: receiptRowSchema,
						paginated: true,
					}),
				},
			)
			.post(
				'/:id/reverse',
				async ({ params, body, erp }) =>
					ok(
						await invoices.reverseReceipt(
							ctxOf(erp),
							receiptIdParamSchema.parse(params).id,
							reasonSchema.parse(body).reason,
						),
					),
				{
					erp: { permission: ['receipt:reverse'] },
					detail: routeDoc({
						summary: 'Reverse a receipt',
						description:
							'Reverses a posted receipt with a reason: the receipt becomes `reversed`, the invoice’s paid, outstanding and status are restored and the receipt’s journal and receivable item are reversed, all in one transaction; when the receipt carried withheld PPh 23, the customer\u2019s bukti potong recorded in Tax as our credit is reversed with it. The receipt’s registry document is voided afterwards.',
						permission: ['receipt:reverse'],
						params: receiptIdParamSchema,
						body: reasonSchema,
						response: receiptSchema,
						errors: {
							404: 'Receipt not found in the caller’s organization (`sales.receiptNotFound`)',
							422: 'The receipt is already reversed (`sales.receiptReversed`)',
						},
					}),
				},
			);
	}
}
