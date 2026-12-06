import { z } from 'zod';
import { PURCHASE_RETURN_STATUSES } from '@drizzle/schemas/procurement.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { docQuantity } from './purchase-request-response.contract';

/**
 * Response bodies of the purchase return routes as `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controller checks each against the service's return
 * type with `AssertDoc<DocFits<…>>`. Nothing here validates a response.
 */

/** `data` of the workflow routes: a purchase return header row. */
export const purchaseReturnViewSchema = z
	.object({
		id: docId('Purchase return id'),
		code: z.string().nullable().describe('Return number, allocated on approval; null before'),
		goodsReceiptId: docId('Goods receipt the goods are returned from'),
		purchaseOrderId: docId('Purchase order of that receipt'),
		supplierCompanyId: docId('Supplier receiving the goods').nullable(),
		warehouseId: docId('Warehouse the goods leave from').nullable(),
		binId: docId('Storage the goods leave from').nullable(),
		status: z.enum(PURCHASE_RETURN_STATUSES).describe('`draft → submitted → approved → shipped`; `cancelled` is possible until shipped'),
		returnDate: docDate(),
		reason: z.string().describe('Why the goods go back'),
		notes: z.string().nullable(),
		totalAmount: docMoney('Value of the returned goods at receipt cost, in minor units'),
		currencyCode: z.string().describe('Always `IDR`'),
		rejectionReason: z.string().nullable().describe('Why the last submission was rejected; the return is back in `draft`'),
		createdBy: docUserId().nullable(),
		submittedBy: docUserId().nullable(),
		submittedAt: docTimestamp().nullable(),
		approvedBy: docUserId().nullable(),
		approvedAt: docTimestamp().nullable(),
		shippedBy: docUserId().nullable(),
		shippedAt: docTimestamp('When the goods left the warehouse').nullable(),
		cancelledBy: docUserId().nullable(),
		cancelledAt: docTimestamp().nullable(),
		cancelledReason: z.string().nullable(),
		journalEntryId: docId('Journal entry posted on shipping (Dr GR/IR, Cr inventory)').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.describe('A purchase return')
	.meta({ id: 'ProcurementPurchaseReturnHeader' });

/** `data` of the list and of `GET /procurement/purchase-returns/:id`: a return with its receipt, PO and supplier. */
export const purchaseReturnRowSchema = purchaseReturnViewSchema
	.extend({
		totalAmount: docMoney('Value of the returned goods at receipt cost, in minor units. Returned as 0 unless the caller holds `product:read_cost`'),
		goodsReceiptCode: z.string().describe('Number of the goods receipt'),
		purchaseOrderCode: z.string().nullable().describe('Number of the purchase order'),
		supplierName: z.string(),
	})
	.describe('A purchase return with its goods receipt, purchase order and supplier')
	.meta({ id: 'ProcurementPurchaseReturn' });

/** One returned line (a row of `procurement.purchase_return_items`). */
export const purchaseReturnItemSchema = z
	.object({
		id: docId('Line id'),
		purchaseReturnId: docId('Owning purchase return'),
		goodsReceiptItemId: docId('Goods receipt line the goods come from'),
		purchaseOrderItemId: docId('Purchase order line that is re-opened on shipping'),
		productId: docId('Item of the product master').nullable(),
		itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036, backfilled from `productId`); null for a line without a catalog item'),
		itemId: z.string().nullable().describe('Catalog item id of `itemType` (same id as `productId` until the cut-over); null for a line without a catalog item'),
		sku: z.string(),
		name: z.string(),
		unit: z.string(),
		quantity: docQuantity('Returned quantity as a decimal string with three decimals'),
		unitCost: docMoney('Receipt unit cost in minor units. Returned as 0 unless the caller holds `product:read_cost`'),
		lineTotal: docMoney('Line value in minor units. Returned as 0 unless the caller holds `product:read_cost`'),
		serialNumbers: z.array(z.string()).nullable().describe('Serial numbers returned, one per unit of a serialized item'),
		movementId: docId('`return_out` stock movement posted on shipping').nullable(),
		sortOrder: z.number().int(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.describe('A purchase return line')
	.meta({ id: 'ProcurementPurchaseReturnItem' });

/** `data` of `GET /procurement/purchase-returns/:id`. */
export const purchaseReturnDetailSchema = purchaseReturnRowSchema
	.extend({
		items: z.array(purchaseReturnItemSchema),
		warehouse: z.object({ code: z.string(), name: z.string() }).nullable().describe('Warehouse the goods leave from'),
		bin: z.object({ code: z.string(), name: z.string().nullable() }).nullable().describe('Storage the goods leave from'),
	})
	.describe('A purchase return with its lines, warehouse and storage')
	.meta({ id: 'ProcurementPurchaseReturnDetail' });

/** `data` of `GET /procurement/purchase-returns/returnable-receipts`. */
export const returnableReceiptSchema = z
	.object({
		id: docId('Goods receipt id'),
		code: z.string(),
		receiptDate: docDate(),
		purchaseOrderId: docId('Purchase order id'),
		purchaseOrderCode: z.string().nullable(),
		supplierName: z.string(),
		items: z.array(
			z.object({
				id: docId('Goods receipt line id (what a return line refers to)'),
				productId: docId('Item id').nullable(),
				sku: z.string(),
				name: z.string(),
				unit: z.string(),
				quantity: docQuantity('Quantity received on this line'),
				returnableQuantity: docQuantity('Quantity still returnable: received minus what live returns already take'),
				serialNumbers: z.array(z.string()).describe('Serials of this line still in stock and not on another return'),
				isSerialized: z.boolean().describe('When true, the return line must name serials from `serialNumbers`'),
			}),
		),
	})
	.describe('A goods receipt with goods that can still be returned');
