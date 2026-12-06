import { z } from 'zod';
import { PO_VAT_MODES, PURCHASE_CATEGORIES, PURCHASE_ORDER_STATUSES } from '@drizzle/schemas/procurement.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { docQuantity } from './purchase-request-response.contract';

/**
 * Response bodies of the purchase order routes as `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controller checks each against the service's return
 * type with `AssertDoc<DocFits<…>>`. Nothing here validates a response.
 */

/** The supplier data frozen onto the order when it was saved (the printed block). */
export const poSupplierSnapshotSchema = z
	.object({
		code: z.string().describe('Supplier code'),
		name: z.string().describe('Legal name, else the trade name'),
		address: z.string().nullable(),
		taxId: z.string().nullable().describe('NPWP'),
		phone: z.string().nullable(),
		email: z.string().nullable(),
		picName: z.string().nullable().describe('Contact person'),
		picTitle: z.string().nullable(),
		picPhone: z.string().nullable(),
		picEmail: z.string().nullable(),
	})
	.describe('Supplier data frozen onto the order, so later supplier edits never change a printed order');

/** `data` of the list, create, update and workflow routes: a purchase order header row. */
export const purchaseOrderViewSchema = z
	.object({
		id: docId('Purchase order id'),
		code: z.string().nullable().describe('PO number `PO/<COMPANY>-<SUPPLIER>/<CAT>/<MMYY>/<SEQ>`, allocated on approval; null before'),
		supplierCompanyId: docId('Supplier company').nullable(),
		supplierPicId: docId('Contact person at the supplier').nullable(),
		projectId: docId('Project the order is bought for (budget commitment)').nullable(),
		supplierSnapshot: poSupplierSnapshotSchema,
		category: z.enum(PURCHASE_CATEGORIES).describe('Purchase category, printed in the number'),
		subject: z.string(),
		status: z
			.enum(PURCHASE_ORDER_STATUSES)
			.describe(
				'`draft → submitted → approved → partially_received → received`; `sent` only on historical rows; `cancelled` and `closed` (short delivery) are final',
			),
		orderDate: docDate('Order date; the number is built from it'),
		expectedDeliveryDate: docDate().nullable(),
		supplierQuoteRef: z.string().nullable().describe('Supplier quotation reference'),
		supplierQuoteDate: docDate().nullable(),
		projectName: z.string().nullable().describe('Free-text project name'),
		buyerPicName: z.string().nullable().describe('Buyer contact printed on the order'),
		vatMode: z.enum(PO_VAT_MODES).describe('`none`, `included` (prices contain VAT) or `added` (VAT on top)'),
		vatRateBps: z.number().int().describe('VAT rate in basis points (1100 = 11%)'),
		subtotal: docMoney('Sum of the line totals in minor units'),
		taxTotal: docMoney('VAT in minor units'),
		grandTotal: docMoney('Amount payable to the supplier, in minor units'),
		currencyCode: z.string().describe('Always `IDR`'),
		paymentTerms: z.string().nullable(),
		terms: z.string().nullable().describe('One term per line; `{{placeholders}}` are resolved when printed'),
		notes: z.string().nullable(),
		letterheadId: docId('Letterhead it prints with; null prints with the default').nullable(),
		rejectionReason: z.string().nullable().describe('Why the last submission was rejected; the order is back in `draft`'),
		createdBy: docUserId().nullable(),
		submittedBy: docUserId().nullable(),
		submittedAt: docTimestamp().nullable(),
		approvedBy: docUserId().nullable(),
		approvedAt: docTimestamp().nullable(),
		sentBy: docUserId('Historical: set when "mark as sent" still existed').nullable(),
		sentAt: docTimestamp().nullable(),
		cancelledBy: docUserId().nullable(),
		cancelledAt: docTimestamp().nullable(),
		cancelledReason: z.string().nullable(),
		closedBy: docUserId().nullable(),
		closedAt: docTimestamp('When a short delivery was closed').nullable(),
		closedReason: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the order is soft-deleted').nullable(),
	})
	.describe('A purchase order')
	.meta({ id: 'ProcurementPurchaseOrder' });

/** One line of a purchase order (a row of `procurement.purchase_order_items`) with its request. */
export const purchaseOrderItemSchema = z
	.object({
		id: docId('Line id'),
		purchaseOrderId: docId('Owning purchase order'),
		productId: docId('Item of the product master').nullable(),
		itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036, backfilled from `productId`); null for a line without a catalog item'),
		itemId: z.string().nullable().describe('Catalog item id of `itemType` (same id as `productId` until the cut-over); null for a line without a catalog item'),
		sku: z.string(),
		name: z.string(),
		specification: z.string().nullable(),
		unit: z.string(),
		quantity: docQuantity('Ordered quantity as a decimal string with three decimals'),
		unitPrice: docMoney('Unit price in minor units'),
		lineTotal: docMoney('Line total in minor units'),
		quantityReceived: docQuantity('Quantity received so far (goods receipts minus shipped returns)'),
		purchaseRequestItemId: docId('Purchase request line this line orders').nullable(),
		sortOrder: z.number().int(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		purchaseRequestId: docId('Purchase request that line belongs to').nullable(),
		purchaseRequestCode: z.string().nullable().describe('Number of that purchase request'),
	})
	.describe('A purchase order line')
	.meta({ id: 'ProcurementPurchaseOrderItem' });

/** `data` of `GET /procurement/purchase-orders/:id`. */
export const purchaseOrderDetailSchema = purchaseOrderViewSchema
	.extend({
		items: z.array(purchaseOrderItemSchema).describe('Lines in order'),
		taxBase: docMoney('Tax base (DPP) in minor units; derived for `included` prices'),
		letterhead: z
			.object({
				id: docId('Letterhead id'),
				name: z.string(),
				headerUrl: z.string().nullable().describe('Short-lived inline URL of the header image'),
				footerUrl: z.string().nullable().describe('Short-lived inline URL of the footer image'),
			})
			.nullable()
			.describe('Letterhead the order prints with (its own, else the default); null prints the generated header'),
	})
	.describe('A purchase order with its lines')
	.meta({ id: 'ProcurementPurchaseOrderDetail' });

/** `data` of `GET /procurement/purchase-orders/last-prices`. */
export const lastPurchasePriceSchema = z
	.object({
		itemId: docId('Catalog item id'),
		unitPrice: docMoney('Unit price on its newest confirmed order, in minor units'),
		purchaseOrderId: docId('That purchase order'),
		purchaseOrderCode: z.string().nullable(),
		orderDate: docDate('Order date of that purchase order'),
	})
	.describe('The last price an item was ordered at');
