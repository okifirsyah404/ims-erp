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

/** One material balance at cost. */
export const stockValuationRowSchema = z
	.object({
		materialId: docId('Material'),
		sku: z.string(),
		name: z.string().describe('Material name'),
		unit: z.string().describe('Unit of measure'),
		warehouseId: docId('Warehouse'),
		warehouseCode: z.string(),
		warehouseName: z.string(),
		binCode: z.string().nullable().describe('Code of the storage; null when the stock is not assigned to one'),
		quantityOnHand: stockQuantity('Quantity on hand'),
		averageCost: docMoney('Moving-average unit cost in IDR minor units'),
		totalValue: docMoney('Value of the quantity at cost in IDR minor units'),
	})
	.describe('One material balance valued at its moving-average cost')
	.meta({ id: 'StockValuationRow' });

/** Value held per warehouse. */
export const stockValuationWarehouseSchema = z
	.object({
		warehouseId: docId('Warehouse'),
		code: z.string(),
		name: z.string(),
		balances: z.number().int().describe('Number of non-zero material balances in the warehouse'),
		productUnits: z.number().int().describe('Number of `in_stock` product units stored in the warehouse'),
		componentUnits: z.number().int().describe('Number of `in_stock` component units stored in the warehouse'),
		materialsValue: docMoney('Materials at moving-average cost in IDR minor units'),
		productUnitsValue: docMoney('`in_stock` product units at their own cost in IDR minor units'),
		componentUnitsValue: docMoney('`in_stock` component units at their own cost in IDR minor units'),
		totalValue: docMoney('Value held in the warehouse (the three values summed) in IDR minor units'),
		assets: z.number().int().describe('Number of live assets and equipment (`inventory.items`, any kind) located in the warehouse'),
		assetsValue: docMoney('Book value of those assets and equipment in IDR minor units; fixed assets, so not part of `totalValue`'),
	})
	.describe('Value of the stock held in one warehouse, split by catalog')
	.meta({ id: 'StockValuationWarehouse' });

/** `data` of `GET /stock/valuation`. */
export const stockValuationSchema = z
	.object({
		meta: paginationMetaSchema.describe('Pagination of `data`'),
		data: z.array(stockValuationRowSchema).describe('One page of non-zero material balances, by warehouse then material'),
		warehouses: z.array(stockValuationWarehouseSchema).describe('Value per warehouse over the same warehouse filter (the text search is ignored)'),
		materialsValue: docMoney('Sum of the warehouse material values in IDR minor units'),
		productUnitsValue: docMoney('Sum of the warehouse product unit values in IDR minor units'),
		componentUnitsValue: docMoney('Sum of the warehouse component unit values in IDR minor units'),
		grandTotal: docMoney('Sum of the warehouse totals in IDR minor units'),
		assetsValue: docMoney('Sum of the warehouse asset and equipment book values in IDR minor units; not part of `grandTotal`'),
	})
	.describe('Inventory value: a page of balances plus the totals');
