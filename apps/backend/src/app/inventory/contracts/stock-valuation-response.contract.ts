import { z } from 'zod';
import { docId, docMoney } from '@http/openapi-fields';
import { paginationMetaSchema } from '@http/response';
import { stockQuantity } from './stock-response.contract';

/**
 * Response body of `GET /stock/valuation` as `/docs` publishes it.
 *
 * @remarks
 * The route answers with `ok(...)`, not `okPaginated`: `data` itself carries the
 * page (`data.data`, `data.meta`) next to the per-warehouse totals. The
 * controller checks the schema against the service's return type with
 * `AssertDoc<DocFits<.>>`.
 */

/** One balance at cost. */
export const stockValuationRowSchema = z
	.object({
		productId: docId('Product'),
		sku: z.string(),
		name: z.string().describe('Product name'),
		unit: z.string().describe('Unit of measure'),
		warehouseId: docId('Warehouse'),
		warehouseCode: z.string(),
		warehouseName: z.string(),
		binCode: z.string().nullable().describe('Code of the storage; null when the stock is not assigned to one'),
		quantityOnHand: stockQuantity('Quantity on hand'),
		averageCost: docMoney('Moving-average unit cost in IDR minor units'),
		totalValue: docMoney('Value of the quantity at cost in IDR minor units'),
	})
	.describe('One stock balance valued at its moving-average cost')
	.meta({ id: 'StockValuationRow' });

/** Value held per warehouse. */
export const stockValuationWarehouseSchema = z
	.object({
		warehouseId: docId('Warehouse'),
		code: z.string(),
		name: z.string(),
		balances: z.number().int().describe('Number of non-zero balances in the warehouse'),
		totalValue: docMoney('Value held in the warehouse in IDR minor units'),
	})
	.describe('Value of the stock held in one warehouse')
	.meta({ id: 'StockValuationWarehouse' });

/** `data` of `GET /stock/valuation`. */
export const stockValuationSchema = z
	.object({
		meta: paginationMetaSchema.describe('Pagination of `data`'),
		data: z.array(stockValuationRowSchema).describe('One page of balances, by warehouse then SKU'),
		warehouses: z.array(stockValuationWarehouseSchema).describe('Value per warehouse over the same warehouse filter (the text search is ignored)'),
		grandTotal: docMoney('Sum of the warehouse totals in IDR minor units'),
	})
	.describe('Inventory value: a page of balances plus the totals');
