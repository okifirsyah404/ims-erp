import { z } from 'zod';
import { PURCHASE_ORDER_STATUSES } from '@drizzle/schemas/procurement.schema';
import { docDate, docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { docQuantity } from './purchase-request-response.contract';

/**
 * Response bodies of the goods receipt routes as `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controller checks each against the service's return
 * type with `AssertDoc<DocFits<…>>`. Nothing here validates a response.
 */

/** `data` of the list: a goods receipt with its PO number and supplier. */
export const goodsReceiptRowSchema = z
	.object({
		id: docId('Goods receipt id'),
		code: z.string().describe('Receipt number (BPB), allocated when it is posted'),
		purchaseOrderId: docId('Purchase order received against'),
		warehouseId: docId('Warehouse the goods went into').nullable(),
		binId: docId('Storage inside the warehouse').nullable(),
		status: docEnum(['posted'], 'Always `posted`: a receipt is immutable; corrections go through stock adjustments'),
		receiptDate: docDate('Date the goods arrived'),
		supplierDeliveryRef: z.string().nullable().describe('Delivery note number of the supplier'),
		receivedBy: docUserId('User who posted the receipt').nullable(),
		notes: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		purchaseOrderCode: z.string().nullable().describe('Number of the purchase order'),
		supplierName: z.string().describe('Supplier name on the purchase order'),
	})
	.describe('A goods receipt')
	.meta({ id: 'ProcurementGoodsReceipt' });

/** One received line (a row of `procurement.goods_receipt_items`). */
export const goodsReceiptItemSchema = z
	.object({
		id: docId('Line id'),
		goodsReceiptId: docId('Owning goods receipt'),
		purchaseOrderItemId: docId('Purchase order line it receives'),
		productId: docId('Item of the product master').nullable(),
		itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036, backfilled from `productId`); null for a line without a catalog item'),
		itemId: z.string().nullable().describe('Catalog item id of `itemType` (same id as `productId` until the cut-over); null for a line without a catalog item'),
		sku: z.string(),
		name: z.string(),
		unit: z.string(),
		quantity: docQuantity('Received quantity as a decimal string with three decimals'),
		unitCost: docMoney('Ex-VAT unit cost in minor units. Returned as 0 unless the caller holds `product:read_cost`'),
		serialNumbers: z.array(z.string()).nullable().describe('Serial numbers received, one per unit of a serialized item'),
		movementId: docId('Stock movement the line posted; null for a non-stock item').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.describe('A goods receipt line')
	.meta({ id: 'ProcurementGoodsReceiptItem' });

/** `data` of `GET /procurement/goods-receipts/:id` and `POST /procurement/goods-receipts`. */
export const goodsReceiptDetailSchema = goodsReceiptRowSchema
	.extend({
		items: z.array(goodsReceiptItemSchema),
		warehouse: z
			.object({ code: z.string(), name: z.string() })
			.nullable()
			.describe('Warehouse received into; null when it is unknown or no longer readable'),
		bin: z
			.object({ code: z.string(), name: z.string().nullable() })
			.nullable()
			.describe('Storage received into, when one was chosen'),
	})
	.describe('A goods receipt with its lines, warehouse and storage')
	.meta({ id: 'ProcurementGoodsReceiptDetail' });

/** `data` of `GET /procurement/goods-receipts/warehouses`. */
export const receivingWarehouseSchema = z
	.object({
		id: docId('Warehouse id'),
		code: z.string(),
		name: z.string(),
		storages: z.array(z.object({ id: docId('Storage id'), code: z.string(), name: z.string().nullable() })).describe('Active storages of the warehouse'),
	})
	.describe('An active warehouse with its active storages');

/** `data` of `GET /procurement/goods-receipts/receivable-orders`. */
export const receivableOrderSchema = z
	.object({
		id: docId('Purchase order id'),
		code: z.string().nullable(),
		subject: z.string(),
		status: z.enum(PURCHASE_ORDER_STATUSES).describe('`approved`, `partially_received` or the historical `sent`'),
		orderDate: docDate(),
		supplierName: z.string(),
		items: z.array(
			z.object({
				id: docId('Purchase order line id (what a receipt line refers to)'),
				productId: docId('Item id').nullable(),
				sku: z.string(),
				name: z.string(),
				unit: z.string(),
				quantity: docQuantity('Ordered quantity'),
				quantityReceived: docQuantity('Quantity received so far'),
				openQuantity: docQuantity('Quantity still open: ordered minus received'),
				isSerialized: z.boolean().describe('When true, the receipt line must list one serial number per unit'),
			}),
		),
	})
	.describe('A purchase order that can still be received, with what is open per line');
